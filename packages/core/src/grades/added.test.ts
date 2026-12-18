// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { MAX_ADDED, readAddedCourses } from './added.js';
import { isDualCredit } from './gpa.config.js';

describe('readAddedCourses', () => {
	it('keeps a well-formed class as is', () => {
		const c = { id: 'add-1', label: 'English 1301', level: 'ap', S1: 95, S2: null };
		expect(readAddedCourses([c])).toEqual([c]);
	});

	it('drops bad ids and duplicates, and clamps everything else to safe values', () => {
		const r = readAddedCourses([
			{ id: 'add-1', label: 'x'.repeat(80), level: 'gifted', S1: 120, S2: -1 },
			{ id: 'add-1', label: 'dupe' },
			{ id: 'extra-2', label: 'not ours' },
			'junk'
		]);
		expect(r).toEqual([{ id: 'add-1', label: 'x'.repeat(60), level: 'regular', S1: null, S2: null }]);
	});

	it('keeps valid nine weeks grades and drops the rest', () => {
		const [r] = readAddedCourses([{ id: 'add-1', label: 'Govt', level: 'ap', S1: 91, S2: null, nw: { NW1: 90, NW2: 92, NW3: 200, SE1: 80 } }]);
		expect(r?.nw).toEqual({ NW1: 90, NW2: 92 });
		expect(readAddedCourses([{ id: 'add-2', label: '', level: 'ap', S1: null, S2: null, nw: { NW1: 'x' } }])[0]).not.toHaveProperty('nw');
	});

	it('caps the list and reads anything that is not an array as empty', () => {
		const many = Array.from({ length: 20 }, (_, i) => ({ id: `add-${i}`, label: '', level: 'regular', S1: null, S2: null }));
		expect(readAddedCourses(many)).toHaveLength(MAX_ADDED);
		expect(readAddedCourses({ id: 'add-1' })).toEqual([]);
		expect(readAddedCourses(null)).toEqual([]);
	});
});

describe('isDualCredit', () => {
	it('matches the dual credit spellings the gpa level rule uses', () => {
		for (const n of ['DUAL CREDIT ENGLISH', 'CS DC', 'dc us history', ' Dual Credit Govt ']) expect(isDualCredit(n)).toBe(true);
	});

	it('leaves other classes alone', () => {
		for (const n of ['ENGLISH 3 AP', 'DCHEM', 'PHYSICS 1 H']) expect(isDualCredit(n)).toBe(false);
	});
});
