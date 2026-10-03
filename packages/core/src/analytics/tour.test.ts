// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import type { AnalyticsRow } from './analytics.js';
import { parseTour, summarizeTour } from './tour.js';

const row = (event: string, detail: string, n: number, day = '2026-05-01'): AnalyticsRow => ({
	day,
	event,
	detail,
	n
});

describe('parseTour', () => {
	it('splits a step view into shown, time and exit counters', () => {
		expect(parseTour('step:2:4500:next')).toEqual([
			{ event: 'tour-step', detail: '2:shown', n: 1 },
			{ event: 'tour-step', detail: '2:ms', n: 4500 },
			{ event: 'tour-step', detail: '2:next', n: 1 }
		]);
	});

	it('caps an idle tab at ten minutes for one view', () => {
		const r = parseTour('step:0:99999999:hide')!;
		expect(r[1]!.n).toBe(600_000);
	});

	it('rejects unknown shapes, exits and huge indexes', () => {
		for (const d of ['', 'x', 'step:1:2:nope', 'step:99:1:next', 'skip:-1', 'step:1:2'])
			expect(parseTour(d)).toBeNull();
	});

	it('turns skip into a count plus steps seen', () => {
		expect(parseTour('skip:3')).toEqual([
			{ event: 'tour', detail: 'skip', n: 1 },
			{ event: 'tour', detail: 'skip-steps', n: 3 }
		]);
	});
});

describe('summarizeTour', () => {
	it('computes rates and averages from counter rows', () => {
		const rows = [
			row('tour', 'start', 10),
			row('tour', 'done', 4),
			row('tour', 'done-ms', 240_000),
			row('tour', 'skip', 5),
			row('tour', 'skip-steps', 15),
			row('tour-step', '0:shown', 10),
			row('tour-step', '0:ms', 50_000),
			row('tour-step', '0:next', 8),
			row('tour-step', '0:skip', 2),
			row('tour-step', '1:shown', 8)
		];
		const s = summarizeTour(rows);
		expect(s.completionRate).toBe(0.4);
		expect(s.avgStepsBeforeSkip).toBe(3);
		expect(s.avgCompleteMs).toBe(60_000);
		expect(s.steps[0]).toMatchObject({ step: 0, shown: 10, ms: 50_000, next: 8, skip: 2 });
		expect(s.steps).toHaveLength(2);
	});

	it('leaves averages null with no data and skips rows before the range', () => {
		const s = summarizeTour([row('tour', 'start', 3, '2026-01-01')], '2026-02-01');
		expect(s.started).toBe(0);
		expect(s.completionRate).toBeNull();
		expect(s.avgCompleteMs).toBeNull();
	});
});
