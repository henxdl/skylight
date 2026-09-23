// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { computeTermGrade, round, type GradedItem } from './calc.js';
import { gradeHistory } from './history.js';
import { PLANO_PERIOD_RULES, rollUpPeriods } from './periods.js';

const g = (id: string, category: string, earned: number | null, possible: number | null): GradedItem => ({
	id,
	category,
	earned,
	possible
});

const WEIGHTS = [
	{ category: 'Major Grades', weight: 60 },
	{ category: 'Minor Grades', weight: 40 }
];

describe('computeTermGrade', () => {
	it('reproduces a real Skyward grade (Calculus: 90% major, 281/300 minor → 91.47)', () => {
		const items = [
			g('1', 'Major Grades', 90, 100),
			g('2', 'Minor Grades', 100, 100),
			g('3', 'Minor Grades', 81, 100),
			g('4', 'Minor Grades', 100, 100)
		];
		const r = computeTermGrade(items, WEIGHTS);
		expect(round(r.percent!)).toBe(91.47);
		expect(round(r.categories[1]!.percent!)).toBe(93.67);
		expect(r.categories.map((c) => c.adjustedWeight)).toEqual([60, 40]);
	});

	it('drops a category with nothing graded and renormalises the rest (real AP Capstone case)', () => {
		const r = computeTermGrade([g('1', 'Minor Grades', 400, 400)], WEIGHTS);
		expect(r.percent).toBe(100);
		expect(r.categories.map((c) => c.adjustedWeight)).toEqual([null, 100]);
	});

	it('sums points within a category rather than averaging assignment percents', () => {
		const r = computeTermGrade([g('1', 'Minor Grades', 1, 2), g('2', 'Minor Grades', 90, 100)], WEIGHTS);
		expect(round(r.percent!)).toBe(round((91 / 102) * 100));
	});

	it('ignores ungraded assignments and returns null when nothing is graded', () => {
		expect(computeTermGrade([g('1', 'Major Grades', null, null)], WEIGHTS).percent).toBeNull();
		expect(computeTermGrade([], WEIGHTS).percent).toBeNull();
	});

	it('matches category names loosely (case/whitespace) but reports unknown ones', () => {
		const r = computeTermGrade([g('1', ' major grades ', 80, 100), g('2', 'Homework', 5, 5)], WEIGHTS);
		expect(r.percent).toBe(80);
		expect(r.unweightedCategories).toEqual(['Homework']);
	});

	it('treats a course with no weight table as one category', () => {
		const r = computeTermGrade([g('1', 'Anything', 8, 10), g('2', 'Other', 9, 10)], null);
		expect(round(r.percent!)).toBe(85);
	});
});

describe('rollUpPeriods (Plano: S1=avg(NW1,NW2), S2=avg(NW3,NW4), FIN=avg(S1,S2))', () => {
	it('mirrors a lone NW1 into S1 and FIN', () => {
		const r = rollUpPeriods({ NW1: 88 }, PLANO_PERIOD_RULES);
		expect(r).toMatchObject({ S1: 88, S2: null, FIN: 88 });
	});

	it('averages populated periods', () => {
		const r = rollUpPeriods({ NW1: 90, NW2: 80, NW3: 70 }, PLANO_PERIOD_RULES);
		expect(r).toMatchObject({ S1: 85, S2: 70, FIN: 77.5 });
	});

	it('is null when nothing feeds a period', () => {
		expect(rollUpPeriods({}, PLANO_PERIOD_RULES).FIN).toBeNull();
	});
});

describe('gradeHistory', () => {
	const dated = (id: string, category: string, earned: number | null, possible: number | null, dueDate: string | null) => ({
		...g(id, category, earned, possible),
		dueDate
	});

	it('replays oldest-first, one point per date, ignoring ungraded and undated items', () => {
		const pts = gradeHistory(
			[
				dated('c', 'Minor Grades', 50, 100, '2026-09-04'),
				dated('a', 'Minor Grades', 100, 100, '2026-08-19'),
				dated('b', 'Minor Grades', 100, 100, '2026-08-19'),
				dated('x', 'Minor Grades', null, null, '2026-09-10'),
				dated('y', 'Minor Grades', 0, 100, null)
			],
			WEIGHTS
		);
		expect(pts).toEqual([
			{ date: '2026-08-19', percent: 100 },
			{ date: '2026-09-04', percent: round((250 / 300) * 100, 10) }
		].map((p) => ({ date: p.date, percent: expect.closeTo(p.percent, 6) })));
	});

	it('never lets a "No Count" item move a point on the timeline', () => {
		const pts = gradeHistory(
			[
				{ ...dated('a', 'Minor Grades', 100, 100, '2026-08-19') },
				{ ...dated('b', 'Minor Grades', 0, 100, '2026-09-04'), noCount: true }
			],
			WEIGHTS
		);
		expect(pts).toEqual([{ date: '2026-08-19', percent: 100 }]);
	});
});

describe('rollUpPeriods with semester exams (80/20, inferred from Academic History)', () => {
	it('blends an exam into its semester at 20%', () => {
		const r = rollUpPeriods({ NW1: 90, NW2: 80, SE1: 100 }, PLANO_PERIOD_RULES);
		expect(r.S1).toBeCloseTo(88);
	});

	it('flows an exam-adjusted semester into the final', () => {
		const r = rollUpPeriods({ NW1: 90, NW2: 90, SE1: 100, NW3: 80, NW4: 80, SE2: 60 }, PLANO_PERIOD_RULES);
		expect(r.S1).toBeCloseTo(92);
		expect(r.S2).toBeCloseTo(76);
		expect(r.FIN).toBeCloseTo(84);
	});

	it('ignores a missing exam, and an exam with no nine-weeks behind it', () => {
		expect(rollUpPeriods({ NW1: 90, NW2: 80, SE1: null }, PLANO_PERIOD_RULES).S1).toBe(85);
		expect(rollUpPeriods({ SE1: 100 }, PLANO_PERIOD_RULES).S1).toBeNull();
	});
});

describe('No Count', () => {
	it('leaves "No Count" assignments out of the grade entirely', () => {
		const w = [{ category: 'Major', weight: 60 }, { category: 'Minor', weight: 40 }];
		const counted = computeTermGrade(
			[
				{ id: '1', category: 'Major', earned: 90, possible: 100 },
				{ id: '2', category: 'Minor', earned: 100, possible: 100 }
			],
			w
		);
		const withNoCount = computeTermGrade(
			[
				{ id: '1', category: 'Major', earned: 90, possible: 100 },
				{ id: '2', category: 'Minor', earned: 100, possible: 100 },
				{ id: '3', category: 'Minor', earned: 0, possible: 100, noCount: true }
			],
			w
		);
		expect(withNoCount.percent).toBe(counted.percent);
		expect(withNoCount.categories[1]).toMatchObject({ earned: 100, possible: 100 });
	});

	it('drops a category whose only assignment is "No Count", like an ungraded one', () => {
		const r = computeTermGrade(
			[
				{ id: '1', category: 'Major', earned: 90, possible: 100 },
				{ id: '2', category: 'Minor', earned: 50, possible: 100, noCount: true }
			],
			[{ category: 'Major', weight: 60 }, { category: 'Minor', weight: 40 }]
		);
		expect(r.percent).toBe(90);
		expect(r.categories[1]!.adjustedWeight).toBeNull();
	});

	it('drops a category where every item is "No Count", even with several of them', () => {
		const r = computeTermGrade(
			[
				{ id: '1', category: 'Major', earned: 90, possible: 100 },
				{ id: '2', category: 'Minor', earned: 50, possible: 100, noCount: true },
				{ id: '3', category: 'Minor', earned: 10, possible: 20, noCount: true },
				{ id: '4', category: 'Minor', earned: null, possible: null, noCount: true }
			],
			[{ category: 'Major', weight: 60 }, { category: 'Minor', weight: 40 }]
		);
		expect(r.percent).toBe(90);
		expect(r.categories[1]).toMatchObject({ earned: 0, possible: 0, percent: null, adjustedWeight: null });
	});

	it('handles a "No Count" item that also has a blank score, same as any other ungraded item', () => {
		const r = computeTermGrade(
			[
				{ id: '1', category: 'Major', earned: 90, possible: 100 },
				{ id: '2', category: 'Major', earned: null, possible: null, noCount: true }
			],
			[{ category: 'Major', weight: 100 }]
		);
		expect(r.percent).toBe(90);
	});

	it('leaves several "No Count" items out of a category alongside items that do count', () => {
		const r = computeTermGrade(
			[
				{ id: '1', category: 'Minor', earned: 100, possible: 100, noCount: true },
				{ id: '2', category: 'Minor', earned: 0, possible: 100, noCount: true },
				{ id: '3', category: 'Minor', earned: 45, possible: 50 }
			],
			[{ category: 'Minor', weight: 100 }]
		);
		expect(r.percent).toBe(90);
		expect(r.categories[0]).toMatchObject({ earned: 45, possible: 50 });
	});

	it('never divides by zero or produces NaN/Infinity when nothing in a period counts', () => {
		const r = computeTermGrade(
			[
				{ id: '1', category: 'Major', earned: 50, possible: 100, noCount: true },
				{ id: '2', category: 'Minor', earned: 20, possible: 100, noCount: true }
			],
			[{ category: 'Major', weight: 60 }, { category: 'Minor', weight: 40 }]
		);
		expect(r.percent).toBeNull();
		expect(Number.isNaN(r.percent)).toBe(false);
		for (const c of r.categories) {
			expect(c.percent).toBeNull();
			expect(c.adjustedWeight).toBeNull();
			expect(Number.isFinite(c.earned)).toBe(true);
			expect(Number.isFinite(c.possible)).toBe(true);
		}
	});
});

describe('round', () => {
	it('rounds a half up on the decimal digits, not on the float just below it', () => {
		expect(round(1.005)).toBe(1.01);
		expect(round(1.255)).toBe(1.26);
	});
});
