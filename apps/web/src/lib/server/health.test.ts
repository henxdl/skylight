// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { checkHealth, classifyOutage, noteOutage, outageLine, parseNotice, retryAfterSeconds, type ProbeDb } from './health';

const NOW = Date.UTC(2030, 2, 4, 18, 30);
const MIDNIGHT = Date.UTC(2030, 2, 5);
const REAL = "Your account has exceeded D1's free tier daily row read limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue. [code: 7500]";

const db = (fail?: unknown): ProbeDb & { calls: () => number; sql: () => string } => {
	let n = 0;
	let last = '';
	return {
		calls: () => n,
		sql: () => last,
		prepare: (sql) => {
			last = sql;
			return {
				first: async () => {
					n++;
					if (fail) throw fail;
					return { id: 'u' };
				}
			};
		}
	};
};

describe('classifyOutage', () => {
	it('keeps a plain sql error out of quota (real case: code 7500 on a missing table)', () => {
		expect(classifyOutage(new Error('no such table: x: SQLITE_ERROR [code: 7500]'), NOW).reason).toBe('db');
	});

	it('reads the real daily limit error and resets at the next utc midnight', () => {
		expect(classifyOutage(new Error(REAL), NOW)).toEqual({ reason: 'db-quota', retryAt: MIDNIGHT });
	});

	it('finds the limit in a wrapped cause', () => {
		const e = new Error('D1_ERROR', { cause: new Error('rows written limit exceeded') });
		expect(classifyOutage(e, NOW).reason).toBe('db-quota');
	});

	it('rolls to the following day exactly at midnight', () => {
		expect(classifyOutage(new Error(REAL), MIDNIGHT).retryAt).toBe(MIDNIGHT + 86_400_000);
	});

	it('treats other D1 failures as plain db with no eta', () => {
		for (const m of ['D1_ERROR: Exceeded maximum DB size', 'D1 DB is overloaded. Too many requests queued.', 'no such table: users']) {
			expect(classifyOutage(new Error(m), NOW)).toEqual({ reason: 'db', retryAt: null });
		}
	});

	it('leaves anything else unknown', () => {
		expect(classifyOutage(new TypeError('x is not a function'), NOW)).toEqual({ reason: 'unknown', retryAt: null });
		expect(classifyOutage('nope', NOW).reason).toBe('unknown');
	});
});

describe('outageLine', () => {
	it('never carries the upstream text', () => {
		expect(outageLine(classifyOutage(new Error(REAL), NOW))).not.toMatch(/D1|7500|paid/);
	});
});

describe('retryAfterSeconds', () => {
	it('counts up to the reset', () => {
		expect(retryAfterSeconds({ reason: 'db-quota', retryAt: NOW + 1500 }, NOW)).toBe(2);
	});

	it('is null without a known or future time', () => {
		expect(retryAfterSeconds({ reason: 'db', retryAt: null }, NOW)).toBeNull();
		expect(retryAfterSeconds({ reason: 'db-quota', retryAt: NOW }, NOW)).toBeNull();
	});
});

describe('checkHealth', () => {
	it('reports a quota failure from the probe', async () => {
		expect(await checkHealth(db(new Error(REAL)), NOW)).toEqual({ reason: 'db-quota', retryAt: MIDNIGHT });
	});

	it('calls an unrecognised probe failure a db outage', async () => {
		expect(await checkHealth(db(new Error('boom')), NOW + 100_000)).toEqual({ reason: 'db', retryAt: null });
	});

	it('probes once per window', async () => {
		const d = db();
		const t = NOW + 400_000;
		expect(await checkHealth(d, t)).toBeNull();
		expect(await checkHealth(d, t + 29_000)).toBeNull();
		expect(d.calls()).toBe(1);
		await checkHealth(d, t + 30_000);
		expect(d.calls()).toBe(2);
	});

	it('probes again once a cached block has reached its reset time', async () => {
		const t = MIDNIGHT - 1000;
		await checkHealth(db(new Error(REAL)), t);
		const d = db();
		expect(await checkHealth(d, MIDNIGHT)).toBeNull();
		expect(d.calls()).toBe(1);
	});

	it('keeps a failure seen by real requests when the probe passes, then lets it age out', async () => {
		const t = MIDNIGHT + 500_000;
		const d = db();
		await checkHealth(d, t);
		noteOutage({ reason: 'db', retryAt: null }, t);
		expect(await checkHealth(d, t + 29_000)).toEqual({ reason: 'db', retryAt: null });
		expect(await checkHealth(d, t + 60_000)).toBeNull();
	});

	it('probes a real table so the read is metered', async () => {
		const d = db();
		await checkHealth(d, MIDNIGHT + 600_000);
		expect(d.sql()).toBe('SELECT id FROM users LIMIT 1');
	});

	it('stays down when a passing read lands in a gap in a quota block', async () => {
		const t = MIDNIGHT + 700_000;
		const blocked = { reason: 'db-quota', retryAt: MIDNIGHT + 86_400_000 };
		expect(await checkHealth(db(new Error(REAL)), t)).toEqual(blocked);
		expect(await checkHealth(db(), t + 30_000)).toEqual(blocked);
		expect(await checkHealth(db(), t + 60_000)).toEqual(blocked);
		expect(await checkHealth(db(new Error(REAL)), t + 90_000)).toEqual(blocked);
		expect(await checkHealth(db(), t + 389_000)).toEqual(blocked);
	});

	it('clears a quota block after a full hold of passing reads', async () => {
		const t = MIDNIGHT + 700_000 + 90_000;
		expect(await checkHealth(db(), t + 300_000)).toBeNull();
	});

	it('holds a quota failure seen by a real request the same way', async () => {
		const t = MIDNIGHT + 2_000_000;
		const d = db();
		await checkHealth(d, t);
		noteOutage({ reason: 'db-quota', retryAt: MIDNIGHT + 86_400_000 }, t);
		expect((await checkHealth(d, t + 299_000))?.reason).toBe('db-quota');
		expect(await checkHealth(d, t + 300_000)).toBeNull();
	});

	it('has nothing to report with no binding', async () => {
		expect(await checkHealth(null, MIDNIGHT + 3_000_000)).toBeNull();
	});
});

describe('parseNotice', () => {
	it('is null when unset or blank', () => {
		expect(parseNotice(undefined, NOW)).toBeNull();
		expect(parseNotice('   ', NOW)).toBeNull();
	});

	it('passes plain text through', () => {
		expect(parseNotice(' Skyward is down for maintenance tonight. ', NOW)).toBe('Skyward is down for maintenance tonight.');
	});

	it('keeps a notice until its expiry, then drops it', () => {
		const v = '2030-03-05T00:00Z|Back soon.';
		expect(parseNotice(v, MIDNIGHT - 1)).toBe('Back soon.');
		expect(parseNotice(v, MIDNIGHT)).toBeNull();
	});

	it('treats a pipe with no valid date as text', () => {
		expect(parseNotice('2030-99-99T00:00Z|hi', NOW)).toBe('2030-99-99T00:00Z|hi');
		expect(parseNotice('a|b', NOW)).toBe('a|b');
	});

	it('caps the length', () => {
		expect(parseNotice('x'.repeat(500), NOW)).toHaveLength(300);
	});
});
