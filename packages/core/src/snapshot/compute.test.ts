// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { coursePeriodPercents, periodPercent } from './compute.js';
import type { SnapshotCourse, SnapshotPeriod } from './types.js';

// 281/300 = 93.6667
const period = (skywardPercent: number | null): SnapshotPeriod => ({
	period: 'NW1', term: 'NW1', termStart: null, termEnd: null, skywardPercent, weights: null,
	assignments: [{ id: '1', name: 'Quiz', category: 'Minor', dueDate: null, earned: 281, possible: 300 }]
});

describe('periodPercent', () => {
	it('keeps the full-precision grade when it rounds to the one skyward shows', () => {
		expect(periodPercent(period(93.67))).toBeCloseTo(93.6667, 4);
		expect(periodPercent(period(93.67))).not.toBe(93.67);
	});

	it('shows the grade skyward reports when ours differs', () => {
		expect(periodPercent(period(93.66))).toBe(93.66);
		expect(periodPercent(period(88))).toBe(88);
	});

	it('stays computed with no skyward grade, and null with nothing graded', () => {
		expect(periodPercent(period(null))).toBeCloseTo(93.6667, 4);
		expect(periodPercent({ ...period(88), assignments: [] })).toBeNull();
	});

	it('feeds the semester rollup', () => {
		const c: SnapshotCourse = { id: '1', code: '1', name: 'ALGEBRA 1', teacher: '', schedule: '', missingAssignments: 0, grid: {}, periods: { NW1: period(88) } };
		expect(coursePeriodPercents(c)).toMatchObject({ NW1: 88, S1: 88 });
	});
});
