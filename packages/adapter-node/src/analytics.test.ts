// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { beforeEach, describe, expect, it } from 'vitest';
import { SqlAnalyticsStore } from '@skylight/adapter-sql';
import { Analytics, periodsAt, weekOf } from '@skylight/core';
import { NodeSqliteDriver } from './index.js';

const at = (iso: string) => Date.parse(iso);
let now = at('2026-09-21T15:00:00Z');
let db: NodeSqliteDriver;
let a: Analytics;

beforeEach(async () => {
	now = at('2026-09-21T15:00:00Z');
	db = new NodeSqliteDriver(':memory:');
	const store = new SqlAnalyticsStore(db);
	await store.migrate();
	a = new Analytics(store, () => now);
});

const uniques = async (detail: string) =>
	(await a.report(60)).rows
		.filter((r) => r.event === 'unique' && r.detail === detail)
		.map((r) => [r.day, r.n]);

describe('periodsAt', () => {
	it("uses Plano's clock, so late evening still counts as that day", () => {
		expect(periodsAt(at('2026-09-21T04:30:00Z'))).toEqual({ day: '2026-09-20', month: '2026-09' });
		expect(periodsAt(at('2026-09-21T05:30:00Z'))).toEqual({ day: '2026-09-21', month: '2026-09' });
	});
});

describe('weekOf', () => {
	it('names a week by its monday', () => {
		expect(weekOf('2026-09-21')).toBe('2026-09-21');
		expect(weekOf('2026-09-27')).toBe('2026-09-21');
		expect(weekOf('2026-09-28')).toBe('2026-09-28');
		expect(weekOf('2026-10-01')).toBe('2026-09-28');
	});
});

describe('Analytics', () => {
	it('counts a person once a week, then files the week under its monday', async () => {
		await a.seen('student', 'alice');
		now = at('2026-09-23T15:00:00Z');
		await a.seen('student', 'alice');
		await a.seen('student', 'bob');
		expect((await a.report()).live.thisWeek).toEqual({ student: 2, visitor: 0, mobile: 0 });

		now = at('2026-09-29T15:00:00Z');
		await a.seen('student', 'alice');
		expect((await a.report()).live.thisWeek).toEqual({ student: 1, visitor: 0, mobile: 0 });
		expect(await uniques('student:week')).toEqual([['2026-09-21', 2]]);
	});

	it('adds up events per day', async () => {
		await a.count('pageview', '/');
		await a.count('pageview', '/');
		await a.count('signin');
		const r = await a.report();
		expect(r.rows).toEqual([
			{ day: '2026-09-21', event: 'pageview', detail: '/', n: 2 },
			{ day: '2026-09-21', event: 'signin', detail: '', n: 1 }
		]);
	});

	it('adds a whole batch in one call, the way the client flushes them', async () => {
		await a.count('pageview', '/app', 4);
		await a.count('pageview', '/app');
		expect((await a.report()).rows).toEqual([
			{ day: '2026-09-21', event: 'pageview', detail: '/app', n: 5 }
		]);
	});

	it('counts a person once a day and once a month', async () => {
		await a.seen('student', 'alice');
		await a.seen('student', 'alice');
		await a.seen('student', 'bob');
		await a.seen('visitor', 'alice');
		expect((await a.report()).live).toMatchObject({
			today: { student: 2, visitor: 1 },
			thisMonth: { student: 2, visitor: 1 }
		});

		now = at('2026-09-22T15:00:00Z');
		await a.seen('student', 'alice');
		expect((await a.report()).live).toMatchObject({
			today: { student: 1 },
			thisMonth: { student: 2 }
		});
	});

	it('counts phone opens as their own distinct set, a subset of students', async () => {
		await a.seen('student', 'alice');
		await a.seen('mobile', 'alice');
		await a.seen('mobile', 'alice');
		await a.seen('student', 'bob');
		expect((await a.report()).live.thisMonth).toEqual({ student: 2, visitor: 0, mobile: 1 });

		now = at('2026-10-02T15:00:00Z');
		expect((await a.report()).live.thisMonth.mobile).toBe(0);
		expect(await uniques('mobile:month')).toEqual([['2026-09-01', 1]]);
	});

	it('counts a person once ever, even across days, months and rollups', async () => {
		await a.seen('student', 'alice');
		await a.seen('student', 'bob');
		expect((await a.report()).live.allTime).toEqual({ student: 2, visitor: 0, mobile: 0 });

		// a month later alice is still only counted once
		now = at('2026-11-05T15:00:00Z');
		await a.seen('student', 'alice');
		await a.seen('student', 'carol');
		expect((await a.report()).live.allTime).toEqual({ student: 3, visitor: 0, mobile: 0 });
	});

	it('never reads all-time under the busiest closed month (guests from before the set existed)', async () => {
		for (const who of ['a', 'b', 'c', 'd']) await a.seen('student', who);
		now = at('2026-11-05T15:00:00Z');
		// september's four are rolled up to a count, only two of them are in the all-time set going forward
		await a.seen('student', 'e');
		expect((await a.report()).live.allTime.student).toBeGreaterThanOrEqual(4);
	});

	it('seeds accounts that predate the all-time set once, and dedupes later visits against them', async () => {
		const store = new SqlAnalyticsStore(db);
		const known = ['alice', 'bob', 'carol'];
		const b = new Analytics(store, () => now, async () => known);
		// bob signed up before the all-time set existed and never came back, carol is new today
		await b.seen('student', 'alice');
		await b.seen('student', 'carol');
		expect((await b.report()).live.allTime.student).toBe(3);

		await b.seen('student', 'bob');
		known.push('dave');
		expect((await b.report()).live.allTime.student).toBe(3);
	});

	it('rolls a finished day up to a number, then forgets its codes and its key', async () => {
		await a.seen('student', 'alice');
		await a.seen('student', 'bob');
		now = at('2026-09-22T15:00:00Z');
		expect(await uniques('student:day')).toEqual([['2026-09-21', 2]]);

		const left = await db.all<{ n: number }>(
			"SELECT COUNT(*) AS n FROM analytics_seen WHERE scope = 'day' AND period = '2026-09-21'"
		);
		const keys = await db.all<{ period: string }>('SELECT period FROM analytics_salts');
		expect(left[0]!.n).toBe(0);
		// alltime is never rolled up, so its salt outlives the closed day, the week and month are still open
		expect(keys.map((k) => k.period).sort()).toEqual(['alltime:all', 'month:2026-09', 'week:2026-09-21']);
	});

	it('rolls a finished month up under its first day', async () => {
		await a.seen('student', 'alice');
		now = at('2026-09-29T15:00:00Z');
		await a.seen('student', 'bob');
		now = at('2026-10-02T15:00:00Z');
		expect(await uniques('student:month')).toEqual([['2026-09-01', 2]]);
	});

	it('never counts a period twice, however often it is rolled up', async () => {
		await a.seen('student', 'alice');
		now = at('2026-09-22T15:00:00Z');
		await a.report();
		await a.report();
		expect(await uniques('student:day')).toEqual([['2026-09-21', 1]]);
	});

	it('never stores who, and cannot match one person across two days', async () => {
		await a.seen('student', 'alice-student-key');
		now = at('2026-09-22T15:00:00Z');
		await a.seen('student', 'alice-student-key');
		const rows = await db.all<{ period: string; code: string }>(
			"SELECT period, code FROM analytics_seen WHERE scope = 'day' ORDER BY period"
		);

		expect(rows).toHaveLength(2);
		expect(rows[0]!.code).not.toBe(rows[1]!.code);
		const everything =
			JSON.stringify(await db.all('SELECT * FROM analytics_seen')) +
			JSON.stringify(await db.all('SELECT * FROM analytics_counts'));
		expect(everything).not.toContain('alice');
	});

	it('ignores an empty identity rather than counting it', async () => {
		await a.seen('student', '');
		expect((await a.report()).live.today.student).toBe(0);
	});
});
