import { describe, expect, it } from 'vitest';
import { countsInGpa, gpaConfigFor } from '@skylight/core';
import { courseGrade, extraCourse, inOrder, moveId, type ExtraCourse } from './derive';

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
