import { beforeEach, describe, expect, it } from 'vitest';
import { SqlAnalyticsStore } from '@skylight/adapter-sql';
import { Analytics, periodsAt } from '@skylight/core';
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


describe('periodsAt', () => {
	it("uses Plano's clock, so late evening still counts as that day", () => {
		expect(periodsAt(at('2026-09-21T04:30:00Z'))).toEqual({ day: '2026-09-20', month: '2026-09' });
		expect(periodsAt(at('2026-09-21T05:30:00Z'))).toEqual({ day: '2026-09-21', month: '2026-09' });
	});
});

describe('Analytics', () => {






	it('never stores who, and cannot match one person across two days', async () => {
		await a.seen('student', 'alice-student-key');
		now = at('2026-09-22T15:00:00Z');
		await a.seen('student', 'alice-student-key');
		const rows = await db.all<{ period: string; code: string }>("SELECT period, code FROM analytics_seen WHERE scope = 'day' ORDER BY period");

		expect(rows).toHaveLength(2);
		expect(rows[0]!.code).not.toBe(rows[1]!.code);
		const everything = JSON.stringify(await db.all('SELECT * FROM analytics_seen')) + JSON.stringify(await db.all('SELECT * FROM analytics_counts'));
		expect(everything).not.toContain('alice');
	});

});
