// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { overviewIsConsistent, withDirections } from './overview.js';

const digest = [
	'Overall average: 93.4 (A)',
	'Semester 1 grades by course:',
	'Spanish 4 AP: 95.0',
	'Calculus BC AP: 91.5',
	'',
	'Recent changes (newest first):',
	'Spanish 4 AP: 95 re-scored 100 → 90 · Class grade 97.0% → 95.0% (−2.00)',
	'Calculus BC AP: 100 on Unit 2 Exam · Class grade 90.3% → 91.5% (+1.20)'
].join('\n');

describe('withDirections', () => {
	it('spells out a drop and a rise with the size (real Spanish 4 AP 97.0 to 95.0 case)', () => {
		const out = withDirections(digest);
		expect(out).toContain('class grade went DOWN from 97.0% to 95.0% (down 2.0 points)');
		expect(out).toContain('class grade went UP from 90.3% to 91.5% (up 1.2 points)');
		expect(out).toContain('re-scored from 100 to 90');
	});

	it('leaves a digest without arrows alone', () => {
		expect(withDirections('Overall average: 90.0 (A)\nnone')).toBe('Overall average: 90.0 (A)\nnone');
	});
});

describe('overviewIsConsistent', () => {
	it('rejects calling the Spanish 97.0 to 95.0 drop an improvement', () => {
		expect(
			overviewIsConsistent('Your overall grade is an A, with a recent improvement in Spanish 4 AP.', digest)
		).toBe(false);
	});

	it('accepts the drop described as a drop, in second person', () => {
		expect(overviewIsConsistent('Your overall grade is an A, though Spanish 4 AP slipped to 95.0.', digest)).toBe(true);
	});

	it('rejects third person', () => {
		expect(overviewIsConsistent("The student's overall grade is an A.", digest)).toBe(false);
	});

	it('rejects a wrong overall letter', () => {
		expect(overviewIsConsistent('Your overall grade is a B right now.', digest)).toBe(false);
	});

	it('rejects a wrong letter phrased as an average, not "overall"', () => {
		expect(overviewIsConsistent('You have a B average of 93.4.', digest)).toBe(false);
		expect(overviewIsConsistent('You have an A average of 93.4.', digest)).toBe(true);
	});

	it('accepts a rise described as a rise', () => {
		expect(overviewIsConsistent('Calculus BC AP is up to 91.5 and you have an A overall.', digest)).toBe(true);
	});
});
