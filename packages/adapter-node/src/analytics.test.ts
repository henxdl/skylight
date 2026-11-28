// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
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
	it('counts weekly students over a rolling 7 days, not since monday', async () => {
		await a.seen('student', 'alice');
		now = at('2026-09-23T15:00:00Z');
		await a.seen('student', 'bob');
		// sunday: alice is 6 days back, still inside the window
		now = at('2026-09-27T15:00:00Z');
		expect((await a.report()).live.weekStudents).toBe(2);

		// next tuesday: the calendar week reset, the rolling one only lost alice
		now = at('2026-09-29T15:00:00Z');
		await a.seen('student', 'carol');
		expect((await a.report()).live.weekStudents).toBe(2);
		expect(await uniques('student:week')).toEqual([['2026-09-21', 2]]);
	});

	it('counts students per school over all time, 7 days and 30 days', async () => {
		await a.seen('student', 'alice', 'Plano West Senior High - 010');
		await a.seen('student', 'bob', 'Plano West Senior High (8/11/2026)');
		await a.seen('student', 'carol', 'Jasper High');
		await a.seen('student', 'dave');
		now = at('2026-10-05T15:00:00Z');
		await a.seen('student', 'alice', 'Plano West Senior High');
		now = at('2026-10-25T15:00:00Z');
		expect((await a.report()).schools).toEqual([
			{ school: 'plano west senior high', allTime: 2, week: 0, month: 1 },
			{ school: 'jasper high', allTime: 1, week: 0, month: 0 }
		]);
		const rows = JSON.stringify(await db.all('SELECT * FROM analytics_schools'));
		expect(rows).not.toContain('alice');
	});

	it('keeps only the busiest schools in the report', async () => {
		for (let i = 0; i < 30; i++)
			await a.seen(
				'student',
				`s${i}`,
				`school ${String.fromCharCode(97 + (i % 26))}${i > 25 ? 'x' : ''}`
			);
		expect((await a.report()).schools).toHaveLength(25);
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
		expect((await a.report()).live.thisMonth).toEqual({ student: 2, visitor: 0, mobile: 1, dopamine: 0 });

		now = at('2026-10-02T15:00:00Z');
		expect((await a.report()).live.thisMonth.mobile).toBe(0);
		expect(await uniques('mobile:month')).toEqual([['2026-09-01', 1]]);
	});

	it('counts a person once ever, even across days, months and rollups', async () => {
		await a.seen('student', 'alice');
		await a.seen('student', 'bob');
		expect((await a.report()).live.allTime).toEqual({ student: 2, visitor: 0, mobile: 0, dopamine: 0 });

		// a month later alice is still only counted once
		now = at('2026-11-05T15:00:00Z');
		await a.seen('student', 'alice');
		await a.seen('student', 'carol');
		expect((await a.report()).live.allTime).toEqual({ student: 3, visitor: 0, mobile: 0, dopamine: 0 });
	});

	it('counts active students over a rolling 30 days, not the calendar month', async () => {
		await a.seen('student', 'alice');
		now = at('2026-10-01T15:00:00Z');
		await a.seen('student', 'alice');
		await a.seen('student', 'bob');
		expect((await a.report()).live.activeStudents).toBe(2);

		now = at('2026-10-20T15:00:00Z');
		await a.seen('student', 'carol');
		expect((await a.report()).live.activeStudents).toBe(3);

		now = at('2026-11-05T15:00:00Z');
		expect((await a.report()).live.activeStudents).toBe(1);
	});

	it('counts a dopamine user once a month and once ever', async () => {
		await a.seen('dopamine', 'alice');
		await a.seen('dopamine', 'alice');
		await a.seen('dopamine', 'bob');
		expect((await a.report()).live.thisMonth.dopamine).toBe(2);

		now = at('2026-11-05T15:00:00Z');
		await a.seen('dopamine', 'alice');
		const { live } = await a.report();
		expect(live.thisMonth.dopamine).toBe(1);
		expect(live.allTime.dopamine).toBe(2);
	});

	it('counts the same person once whether they signed up, logged in or synced', async () => {
		// all three paths hand over the same student key, the keyed hash of the skyward username
		await a.seen('student', 'alice-key'); // signup
		await a.seen('student', 'alice-key'); // login
		now = at('2026-11-05T15:00:00Z');
		await a.seen('student', 'alice-key'); // sync after deleting the account
		await a.student('alice-key');
		await a.seen('student', 'bob-key');
		expect((await a.report()).live.allTime.student).toBe(2);
		const rows = await db.all<{ first_seen: string }>(
			'SELECT first_seen FROM analytics_students ORDER BY first_seen'
		);
		expect(rows.map((r) => r.first_seen)).toEqual(['2026-09-21', '2026-11-05']);
	});

	it('reads all-time straight from the table, with no floor from a busier closed month', async () => {
		await db.run(
			"INSERT INTO analytics_counts (day, event, detail, n) VALUES ('2026-08-01', 'unique', 'student:month', 40)"
		);
		await a.seen('student', 'alice');
		expect((await a.report()).live.allTime.student).toBe(1);
	});

	it('keeps all-time students out of the generic seen table', async () => {
		await a.seen('student', 'alice');
		await a.seen('visitor', 'alice');
		const rows = await db.all<{ kind: string }>(
			"SELECT kind FROM analytics_seen WHERE scope = 'alltime'"
		);
		expect(rows).toEqual([{ kind: 'visitor' }]);
	});

	it('seeds existing accounts once, and dedupes later visits against them', async () => {
		const store = new SqlAnalyticsStore(db);
		const known = ['alice', 'bob', 'carol'];
		const b = new Analytics(
			store,
			() => now,
			async () => known
		);
		// bob signed up before the table existed and never came back, carol is new today
		await b.seen('student', 'alice');
		await b.seen('student', 'carol');
		expect((await b.report()).live.allTime.student).toBe(3);

		await b.seen('student', 'bob');
		// a later report doesn't seed again, dave only counts once he shows up
		known.push('dave');
		expect((await b.report()).live.allTime.student).toBe(3);
		await b.seen('student', 'dave');
		expect((await b.report()).live.allTime.student).toBe(4);
	});

	it('only creates tables on migrate, so a cold start reads no rows', async () => {
		const run: string[] = [];
		await new SqlAnalyticsStore({ exec: async (sql: string) => void run.push(sql) } as never).migrate();
		expect(run.length).toBeGreaterThan(0);
		expect(run.every((sql) => sql.startsWith('CREATE '))).toBe(true);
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
		expect(keys.map((k) => k.period).sort()).toEqual([
			'alltime:all',
			'month:2026-09',
			'week:2026-09-21'
		]);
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

	it('counts a breakdown kind once per week and rolls it up under the monday', async () => {
		await a.seenIn('week', 'c2026-09-14', 'alice');
		await a.seenIn('week', 'c2026-09-14', 'alice');
		await a.seenIn('week', 'c2026-09-14', 'bob');
		expect((await a.report()).live.kinds.week['c2026-09-14']).toBe(2);
		now = at('2026-09-28T15:00:00Z');
		expect(await uniques('c2026-09-14:week')).toEqual([['2026-09-21', 2]]);
		const scopes = await db.all<{ scope: string }>("SELECT DISTINCT scope FROM analytics_seen WHERE kind LIKE 'c%'");
		expect(scopes).toEqual([]);
	});

	it('counts a day breakdown in the day scope only', async () => {
		await a.seenIn('day', 'outage', 'u1');
		await a.seenIn('day', 'outage', 'u2');
		expect((await a.report()).live.kinds.day.outage).toBe(2);
		const scopes = await db.all<{ scope: string }>("SELECT DISTINCT scope FROM analytics_seen WHERE kind = 'outage'");
		expect(scopes).toEqual([{ scope: 'day' }]);
	});

	it('refuses odd kinds and the built-in ones', async () => {
		for (const kind of ['', 'Bad Kind', 'student', 'x'.repeat(30)]) await a.seenIn('week', kind, 'alice');
		expect(await db.all('SELECT * FROM analytics_seen')).toEqual([]);
	});
});
