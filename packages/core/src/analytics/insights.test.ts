// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import type { AnalyticsReport, AnalyticsRow } from './analytics.js';
import { cohortKind, summarizeInsights } from './insights.js';

const row = (event: string, detail: string, n: number, day = '2026-12-10'): AnalyticsRow => ({ day, event, detail, n });

function report(rows: AnalyticsRow[], live: Partial<AnalyticsReport['live']> = {}): AnalyticsReport {
	const zero = { student: 0, visitor: 0, mobile: 0, dopamine: 0 };
	return {
		from: '2026-11-15',
		to: '2026-12-14',
		rows,
		live: {
			day: '2026-12-14',
			month: '2026-12',
			today: zero,
			thisMonth: zero,
			allTime: zero,
			activeStudents: 40,
			weekStudents: 20,
			kinds: { day: {}, week: {} },
			...live
		},
		schools: [],
		background: null,
		themes: null
	};
}

describe('cohortKind', () => {
	it('names the signup week and skips accounts older than the grid', () => {
		const now = Date.parse('2026-12-14T18:00:00Z');
		expect(cohortKind(Date.parse('2026-12-02T18:00:00Z'), now)).toBe('c2026-11-30');
		expect(cohortKind(Date.parse('2026-01-02T18:00:00Z'), now)).toBeNull();
	});
});

describe('summarizeInsights', () => {
	it('averages finished days for daily students and divides by monthly for stickiness', () => {
		const s = summarizeInsights(
			report([row('unique', 'student:day', 8, '2026-12-12'), row('unique', 'student:day', 12, '2026-12-13'), row('unique', 'student:day', 99, '2026-12-14')])
		);
		expect(s.usage).toEqual({ dau: 10, wau: 20, mau: 40, stickiness: 0.25 });
	});

	it('builds the funnel with step to step rates and sample conversion', () => {
		const s = summarizeInsights(
			report([
				row('pageview', '/(site)', 100),
				row('pageview', '/app/signup', 40),
				row('funnel', 'signup-submit', 20),
				row('funnel', 'signup-ok', 8),
				row('funnel', 'signup-ok-sample', 2),
				row('funnel', 'sample', 10),
				row('funnel', 'first-grades', 9),
				row('tour', 'start', 9),
				row('tour', 'done', 3)
			])
		);
		expect(s.funnel.map((f) => f.n)).toEqual([100, 40, 20, 10, 9, 9, 3]);
		expect(s.funnel[0]!.rate).toBeNull();
		expect(s.funnel[3]!.rate).toBe(0.5);
		expect(s.sample).toEqual({ started: 10, converted: 2, rate: 0.2 });
	});

	it('builds the phone funnel in order with the server-counted redeem step', () => {
		const s = summarizeInsights(
			report([
				row('phone', 'prompt-shown', 50),
				row('phone', 'qr-shown', 20),
				row('phone', 'qr-redeemed', 10),
				row('phone', 'installed', 4),
				row('phone', 'push-on', 3)
			])
		);
		expect(s.phone.map((f) => f.n)).toEqual([50, 20, 10, 4, 3]);
		expect(s.phone[0]!.rate).toBeNull();
		expect(s.phone[1]!.rate).toBe(0.4);
		expect(s.phone[2]!.step).toBe('Signed in on phone');
	});

	it('reads retention from weekly cohort uniques plus the live week', () => {
		const s = summarizeInsights(
			report(
				[
					row('unique', 'c2026-11-16:week', 10, '2026-11-16'),
					row('unique', 'c2026-11-16:week', 5, '2026-11-23'),
					row('unique', 'c2026-11-16:week', 4, '2026-11-30'),
					row('unique', 'c2026-12-07:week', 3, '2026-12-07')
				],
				{ kinds: { day: {}, week: { 'c2026-11-16': 2, 'c2026-12-07': 1, student: 9 } } }
			)
		);
		expect(s.cohorts).toEqual([
			{ week: '2026-12-07', size: 3, ret: { 1: 1 / 3, 2: null, 4: null, 8: null } },
			{ week: '2026-11-16', size: 10, ret: { 1: 0.5, 2: 0.4, 4: 0.2, 8: null } }
		]);
	});

	it('splits sync failures by code and plano hour and rates them against finished syncs', () => {
		const s = summarizeInsights(
			report([
				row('sync-ms', 'account:<5s', 6),
				row('sync-ms', 'background:<10s', 2),
				row('sync-fail', 'account:credentials:07', 1),
				row('sync-fail', 'background:upstream:07', 1)
			])
		);
		expect(s.sync.ok).toBe(8);
		expect(s.sync.failed).toBe(2);
		expect(s.sync.rate).toBe(0.8);
		expect(s.sync.hours[7]).toBe(2);
		expect(s.sync.ms.find((r) => r.key === 'account')!.buckets['<5s']).toBe(6);
	});

	it('fills the weekday by hour grid and the active splits', () => {
		const s = summarizeInsights(
			report([row('grades-at', 'tue:15', 4), row('grades-at', 'bad:99', 4), row('active', 'pwa:phone:t2', 3), row('active', 'tab:desktop:t1', 1)])
		);
		expect(s.gradesAt[1]![15]).toBe(4);
		expect(s.gradesAt.flat().reduce((a, n) => a + n, 0)).toBe(4);
		expect(s.active).toEqual({ display: { pwa: 3, tab: 1 }, device: { phone: 3, desktop: 1 }, mode: { t2: 3, t1: 1 } });
	});

	it('takes grade levels from the live week, or the last closed one', () => {
		const rows = [row('unique', 'g9:week', 4, '2026-11-30'), row('unique', 'g9:week', 6, '2026-12-07'), row('unique', 'g10:week', 2, '2026-12-07')];
		expect(summarizeInsights(report(rows)).gradeLevels).toEqual([
			{ level: 9, n: 6 },
			{ level: 10, n: 2 }
		]);
		expect(summarizeInsights(report(rows, { kinds: { day: {}, week: { g11: 3 } } })).gradeLevels).toEqual([{ level: 11, n: 3 }]);
	});
});
