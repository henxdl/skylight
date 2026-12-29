// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { coursePeriodPercents, periodPercent, teacherOverride } from './compute.js';
import type { SnapshotAssignment, SnapshotCourse, SnapshotPeriod } from './types.js';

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

describe('coursePeriodPercents exams', () => {
	it('rolls the semester up from the exact exam score, not the whole percent the grid shows', () => {
		const c: SnapshotCourse = {
			id: '1', code: '1', name: 'AP WORLD HISTORY', teacher: '', schedule: '', missingAssignments: 0,
			grid: { NW1: { raw: '94', percent: 94 }, SE1: { raw: '96', percent: 96.3, readAt: '2026-12-20T00:00:00.000Z' } },
			periods: { NW1: period(null) }
		};
		expect(coursePeriodPercents(c).S1).toBeCloseTo(94.1933, 4);
	});
});

describe('teacherOverride', () => {
	// 60% major + 40% minor, 85 and 94 -> 88.6
	const items: SnapshotAssignment[] = [
		{ id: '1', name: 'Test', category: 'Major', dueDate: '2026-09-01', earned: 85, possible: 100 },
		{ id: '2', name: 'Quiz', category: 'Minor', dueDate: '2026-09-02', earned: 188, possible: 200 }
	];
	const WEIGHTS = [{ category: 'Major', weight: 60 }, { category: 'Minor', weight: 40 }];
	const nw = (raw: string, over: Partial<SnapshotPeriod> = {}): SnapshotCourse => ({
		id: '1', code: '1', name: 'AP CALCULUS BC', teacher: '', schedule: '', missingAssignments: 0,
		grid: { NW1: { raw, percent: Number(raw) } },
		periods: { NW1: { ...period(88.6), assignments: items, weights: WEIGHTS, parseRev: 7, readRaw: raw, ...over } }
	});

	it('shows both when the teacher posts a grade the assignments do not add up to (88.6 calculated, 90 posted)', () => {
		expect(teacherOverride(nw('90'), 'NW1')).toEqual({ calculated: 88.6, posted: 90 });
	});

	it('uses the posted grade for the semester and gpa', () => {
		expect(coursePeriodPercents(nw('90'))).toMatchObject({ NW1: 90, S1: 90 });
		expect(coursePeriodPercents(nw('89')).NW1).toBeCloseTo(88.6, 4);
	});

	it('treats skyward rounding as no override (88.6 shows as 89)', () => {
		expect(teacherOverride(nw('89'), 'NW1')).toBeNull();
	});

	it('flags nothing unless our calc matches skyward\'s own percent to the cent', () => {
		expect(teacherOverride(nw('90', { skywardPercent: 90 }), 'NW1')).toBeNull();
		expect(teacherOverride(nw('90', { skywardPercent: null }), 'NW1')).toBeNull();
	});

	it('flags nothing when a no count, dropped or ungraded score is what tells them apart', () => {
		const extra = { id: '3', name: 'Retake', category: 'Major', dueDate: '2026-09-03', earned: 100, possible: 100 };
		expect(teacherOverride(nw('90', { assignments: [...items, extra] }), 'NW1')).toBeNull();
		expect(teacherOverride(nw('90', { assignments: [...items, { ...extra, noCount: true, dropped: true }] }), 'NW1')).toEqual({ calculated: 88.6, posted: 90 });
		expect(teacherOverride(nw('90', { assignments: [...items, { ...extra, category: 'Extra' }] }), 'NW1')).toBeNull();
	});

	it('flags nothing for a copy that is incomplete, list-built or read against an older cell', () => {
		const cut = nw('90');
		delete cut.periods.NW1!.parseRev;
		expect(teacherOverride(cut, 'NW1')).toBeNull();
		expect(teacherOverride(nw('90', { listOnly: true }), 'NW1')).toBeNull();
		expect(teacherOverride(nw('90', { readRaw: '89' }), 'NW1')).toBeNull();
	});
});
