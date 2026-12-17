import { describe, expect, it } from 'vitest';
import { countsInGpa, gpaConfigFor } from '@skylight/core';
import type { SnapshotCourse } from '@skylight/core';
import { addedGpaCourses, courseGrade, extraCourse, fmtDelta, gridGrade, inOrder, moveId, overrideNote, overrideOf, readGrade, skywardCourses, type ExtraCourse } from './derive';

const x = (id: string, more: Partial<ExtraCourse> = {}): ExtraCourse => ({ id, label: '', level: 'regular', ...more });
const rows = (...ids: string[]) => ids.map((id) => ({ id }));
const ids = (r: Array<{ id: string }>) => r.map((e) => e.id);

describe('inOrder', () => {
	it('follows the saved order', () => {
		expect(ids(inOrder(rows('a', 'b', 'c'), ['c', 'a', 'b']))).toEqual(['c', 'a', 'b']);
	});

	it('keeps the natural order with nothing saved', () => {
		expect(ids(inOrder(rows('a', 'b'), []))).toEqual(['a', 'b']);
	});

	it('puts a class missing from the order at the end and skips ids that are gone', () => {
		expect(ids(inOrder(rows('a', 'new', 'b'), ['b', 'gone', 'a']))).toEqual(['b', 'a', 'new']);
	});
});

describe('moveId', () => {
	it('moves a row up or down and clamps at the ends', () => {
		expect(moveId(['a', 'b', 'c'], 'c', 0)).toEqual(['c', 'a', 'b']);
		expect(moveId(['a', 'b', 'c'], 'a', 2)).toEqual(['b', 'c', 'a']);
		expect(moveId(['a', 'b'], 'a', -1)).toEqual(['a', 'b']);
		expect(moveId(['a', 'b'], 'b', 5)).toEqual(['a', 'b']);
	});
});

describe('extraCourse', () => {
	it('rolls typed nine-weeks and exam grades into a semester like a real class', () => {
		const c = extraCourse(x('n1'));
		expect(courseGrade(c, 'S1', undefined, { NW1: 90, NW2: 90, SE1: 90 })).toBe(90);
		expect(courseGrade(c, 'S1')).toBeNull();
	});

	it('carries the level into the name so the gpa weights it', () => {
		const cfg = gpaConfigFor(null);
		expect(cfg.classify(extraCourse(x('n1', { label: 'Physics', level: 'ap' })).name)).toBe('ap');
		expect(cfg.classify(extraCourse(x('n1', { label: 'Physics', level: 'honors' })).name)).toBe('honors');
		expect(countsInGpa(extraCourse(x('n1')), cfg)).toBe(true);
	});
});

const nw = (period: string, earned: number) => ({
	period,
	term: period,
	termStart: null,
	termEnd: null,
	skywardPercent: earned,
	weights: [{ category: 'Major Grades', weight: 100 }],
	assignments: [{ id: `${period}-a`, name: 'Test', category: 'Major Grades', dueDate: '2026-09-01', earned, possible: 100 }]
});
const cell = (percent: number) => ({ raw: String(percent), percent });
const COURSE: SnapshotCourse = {
	...extraCourse(x('c1', { label: 'Calculus' })),
	grid: { NW1: cell(90), NW2: cell(90), SE1: cell(90), S1: cell(90), NW3: cell(90), NW4: cell(90), SE2: cell(90), S2: cell(90), FIN: cell(91) },
	periods: { NW1: nw('NW1', 90), NW2: nw('NW2', 90), NW3: nw('NW3', 90), NW4: nw('NW4', 90) }
};

describe('gridGrade', () => {
	it("keeps skyward's own final when nothing is edited", () => {
		expect(gridGrade(COURSE, 'FIN')).toBe(91);
		expect(gridGrade(COURSE, 'FIN', {}, {})).toBe(91);
	});

	it('rolls the final up from the what-if semesters once an assignment is edited', () => {
		const wi = { NW1: { edits: { 'NW1-a': { earned: 50 } } } };
		expect(gridGrade(COURSE, 'S1', wi)).toBe(74);
		expect(gridGrade(COURSE, 'FIN', wi)).toBe(82);
		expect(gridGrade(COURSE, 'SE1', wi)).toBe(90);
	});

	it('uses a typed exam over the grid', () => {
		expect(gridGrade(COURSE, 'SE2', undefined, { SE2: 70 })).toBe(70);
		expect(gridGrade(COURSE, 'FIN', undefined, { SE2: 70 })).toBe(88);
	});
});

describe('fmtDelta', () => {
	it('uses a real minus sign and whole percents by default', () => {
		expect(fmtDelta(2.4)).toBe('+2');
		expect(fmtDelta(-1.6)).toBe('−2');
		expect(fmtDelta(-0.25, 1)).toBe('−0.3');
	});
});

describe('readGrade', () => {
	it('reads a percent, and a letter as the middle of its band', () => {
		expect(readGrade('92.5')).toBe(92.5);
		expect(readGrade('88%')).toBe(88);
		expect(readGrade('a')).toBe(95);
		expect(readGrade('B+')).toBe(85);
		expect(readGrade(' c- ')).toBe(75);
		expect(readGrade('F')).toBe(69);
		expect(readGrade('D')).toBeUndefined();
	});

	it('is null when empty and undefined when it cannot be read', () => {
		expect(readGrade('  ')).toBeNull();
		expect(readGrade('E')).toBeUndefined();
		expect(readGrade('111')).toBeUndefined();
		expect(readGrade('-3')).toBeUndefined();
	});
});

describe('added classes', () => {
	const added = [{ id: 'add-1', label: 'Dc English 1301', level: 'ap' as const, S1: 95, S2: null }];

	it('leaves a skyward class to the added one with the same name, so it never counts twice', () => {
		const sky = [{ ...COURSE, id: 'dc', name: 'DC ENGLISH  1301' }, COURSE];
		expect(skywardCourses(sky, added).map((c) => c.id)).toEqual(['c1']);
	});

	it('turns each graded semester into a weighted gpa row', () => {
		const rows = addedGpaCourses(added, 'S2');
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ name: 'Dc English 1301 AP', sem: 'S1', percent: 95, credit: 0.5, finished: true });
		expect(gpaConfigFor(null).classify(rows[0]!.name)).toBe('ap');
	});
});

describe('teacher override', () => {
	const c: SnapshotCourse = {
		id: 'c1', code: '', name: 'AP CALCULUS BC', teacher: '', schedule: '', missingAssignments: 0,
		grid: { NW1: { raw: '90', percent: 90 } },
		periods: {
			NW1: {
				period: 'NW1', term: 'NW1', termStart: null, termEnd: null, skywardPercent: 88.6, parseRev: 7, readRaw: '90',
				weights: [{ category: 'Major', weight: 60 }, { category: 'Minor', weight: 40 }],
				assignments: [
					{ id: '1', name: 'Test', category: 'Major', dueDate: '2026-09-01', earned: 85, possible: 100 },
					{ id: '2', name: 'Quiz', category: 'Minor', dueDate: '2026-09-02', earned: 188, possible: 200 }
				]
			}
		}
	};

	it('shows the posted grade and says what the assignments add up to', () => {
		expect(courseGrade(c, 'NW1')).toBe(90);
		const o = overrideOf(c, 'NW1');
		expect(o).toEqual({ calculated: 88.6, posted: 90 });
		expect(overrideNote(o!)).toBe('Calculated 88.60%, teacher posted 90%');
	});

	it('steps aside for a what-if or a typed grade, and for derived periods', () => {
		expect(overrideOf(c, 'NW1', { NW1: { edits: { '1': { earned: 100 } } } })).toBeNull();
		expect(overrideOf(c, 'NW1', {}, { NW1: 95 })).toBeNull();
		expect(overrideOf(c, 'S1')).toBeNull();
		expect(overrideOf(c, 'NW1', { NW2: { edits: { x: { earned: 1 } } } })).not.toBeNull();
	});
});
