// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { courseClaimsAreGrounded, numbersAreGrounded, parseCourseGrades } from './grounded.js';

const facts = 'Calculus BC AP: 91.5\nSpanish 4 AP: 93.3\nCalculus BC AP: 100 on Unit 2 Exam · Ovr 90.3 → 91.5';

describe('numbersAreGrounded', () => {
	it('accepts numbers from the facts, and those numbers rounded', () => {
		expect(numbersAreGrounded('100 on the new Unit 2 Exam. Overall 90 to 92.', facts)).toBe(true);
		expect(numbersAreGrounded('Calculus is at 91.5 and Spanish 4 at 93.3.', facts)).toBe(true);
		expect(numbersAreGrounded('Nothing has changed.', facts)).toBe(true);
	});

	it('rejects a figure that is nowhere in the facts', () => {
		expect(numbersAreGrounded('A 2.5 point increase.', facts)).toBe(false);
		expect(numbersAreGrounded('English 85 and Biology 92.', facts)).toBe(false);
	});

	it('does not accept a wrong nearby number', () => {
		expect(numbersAreGrounded('Overall 90 to 95.', facts)).toBe(false);
	});
});

describe('parseCourseGrades', () => {
	it('pulls course: grade lines out of a digest, and skips the overall/lowest/change lines', () => {
		const digest = [
			'Overall average: 95.1 (A)',
			'Lowest grade: Engineering Science at 94.1',
			'Semester 1 grades by course:',
			'Engineering Science: 94.1',
			'Calculus BC AP: 97.2',
			'',
			'Recent changes (newest first):',
			'Calculus BC AP: 100 on Unit 2 Exam · Ovr 96.1 → 97.2'
		].join('\n');
		expect(parseCourseGrades(digest)).toEqual([
			{ name: 'Engineering Science', grade: 94.1 },
			{ name: 'Calculus BC AP', grade: 97.2 }
		]);
	});
});

describe('courseClaimsAreGrounded', () => {
	const courses = [
		{ name: 'Engineering Science', grade: 94.1 },
		{ name: 'Calculus BC AP', grade: 97.2 }
	];

	it('accepts a class paired with its own real grade', () => {
		expect(
			courseClaimsAreGrounded(
				'Overall grade remains an A, with Engineering Science lowest at 94.1.',
				courses
			)
		).toBe(true);
	});

	it('accepts text that names no class at all', () => {
		expect(courseClaimsAreGrounded('Overall grade remains an A.', courses)).toBe(true);
	});

	// a real number, just pulled from a different class
	it("rejects a class paired with a different class's grade", () => {
		expect(
			courseClaimsAreGrounded(
				'Overall grade remains an A, with Engineering Science lowest at 97.2.',
				courses
			)
		).toBe(false);
	});

	it('rejects a class paired with a number that matches nothing', () => {
		expect(
			courseClaimsAreGrounded(
				'Overall grade remains an A, with Engineering Science lowest at 88.',
				courses
			)
		).toBe(false);
	});
});
