import { describe, expect, it } from 'vitest';
import { computeTermGrade, round, type GradedItem } from './calc.js';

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

});

describe('round', () => {
	it('rounds a half up on the decimal digits, not on the float just below it', () => {
		expect(round(1.005)).toBe(1.01);
		expect(round(1.255)).toBe(1.26);
	});
});
