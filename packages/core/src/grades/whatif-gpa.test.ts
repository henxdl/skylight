import { describe, expect, it } from 'vitest';
import { computeTermGrade, round, type GradedItem } from './calc.js';
import { applyWhatIf, neededScore } from './whatif.js';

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
const CALC = [
	g('1', 'Major Grades', 90, 100),
	g('2', 'Minor Grades', 100, 100),
	g('3', 'Minor Grades', 81, 100),
	g('4', 'Minor Grades', 100, 100)
];

describe('applyWhatIf', () => {
	it('edits, deletes and adds without mutating the real data', () => {
		const before = JSON.stringify(CALC);
		const out = applyWhatIf(CALC, {
			edits: { '3': { earned: 100 } },
			deleted: ['1'],
			added: [g('h1', 'Major Grades', 70, 100)]
		});
		expect(JSON.stringify(CALC)).toBe(before);
		expect(out.map((i) => i.id)).toEqual(['2', '3', '4', 'h1']);
		expect(out.find((i) => i.id === '3')!.earned).toBe(100);
		expect(round(computeTermGrade(out, WEIGHTS).percent!)).toBe(round(70 * 0.6 + 100 * 0.4));
	});

	it('an edit to earned: null marks an assignment ungraded', () => {
		const out = applyWhatIf(CALC, { edits: { '1': { earned: null } } });
		expect(computeTermGrade(out, WEIGHTS).categories[0]!.percent).toBeNull();
	});

	it('keeps a "No Count" item out of the grade even after a what-if edit to its score', () => {
		const items = [...CALC, { ...g('nc', 'Minor Grades', 0, 100), noCount: true }];
		const before = computeTermGrade(items, WEIGHTS).percent;
		const out = applyWhatIf(items, { edits: { nc: { earned: 100, possible: 100 } } });
		const edited = out.find((i) => i.id === 'nc')!;
		expect(edited.noCount).toBe(true);
		expect(computeTermGrade(out, WEIGHTS).percent).toBe(before);
	});

	it('clamps a negative edit to zero instead of producing a nonsense grade', () => {
		const out = applyWhatIf(CALC, { edits: { '3': { earned: -20 } } });
		expect(out.find((i) => i.id === '3')!.earned).toBe(0);
	});

	it('clamps a negative hypothetical the same way', () => {
		const out = applyWhatIf(CALC, { added: [g('h1', 'Major Grades', -5, 100)] });
		expect(out.find((i) => i.id === 'h1')!.earned).toBe(0);
	});

	it('counts an added hypothetical normally, since it has no "No Count" flag of its own', () => {
		const out = applyWhatIf(CALC, { added: [g('h1', 'Major Grades', 0, 100)] });
		expect(round(computeTermGrade(out, WEIGHTS).percent!)).toBeLessThan(round(computeTermGrade(CALC, WEIGHTS).percent!));
	});
});


