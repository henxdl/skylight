import { describe, expect, it } from 'vitest';
import type { GradedItem } from './calc.js';
import { improveTip } from './improve.js';

const g = (id: string, category: string, earned: number): GradedItem => ({ id, category, earned, possible: 100 });
const WEIGHTS = [
	{ category: 'Major', weight: 60 },
	{ category: 'Minor', weight: 40 }
];

describe('improveTip', () => {
	it('names the category costing the most and the score that reaches the next letter', () => {
		const tip = improveTip([g('1', 'Major', 80), g('2', 'Minor', 95)], WEIGHTS);
		expect(tip).toMatchObject({ category: 'Major', target: 90, score: 94 });
		expect(tip?.lost).toBeCloseTo(12);
	});

	it('gives no score when one assignment cannot reach the target', () => {
		expect(improveTip([g('1', 'Major', 70), g('2', 'Major', 70), g('3', 'Minor', 100)], WEIGHTS)).toMatchObject({ category: 'Major', target: 90, score: null });
	});

	it('weighs the gap, so a lower but lighter category can lose to a heavier one', () => {
		const heavy = [{ category: 'Major', weight: 90 }, { category: 'Minor', weight: 10 }];
		expect(improveTip([g('1', 'Major', 85), g('2', 'Minor', 50)], heavy)?.category).toBe('Major');
	});

	it('has no target once the shown letter is already an A', () => {
		expect(improveTip([g('1', 'Major', 90), g('2', 'Minor', 89)], WEIGHTS)).toMatchObject({ target: null, score: null });
	});

	it('stays quiet with nothing graded or almost nothing lost', () => {
		expect(improveTip([], WEIGHTS)).toBeNull();
		expect(improveTip([g('1', 'Major', 100), g('2', 'Minor', 99.5)], WEIGHTS)).toBeNull();
	});
});
