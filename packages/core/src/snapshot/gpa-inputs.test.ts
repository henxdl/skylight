import { describe, expect, it } from 'vitest';
import type { AcademicHistory } from '../skyward/parse/academic-history.js';
import { priorGpaCourses, schoolYearOf, semesterFinished } from './gpa-inputs.js';
import type { SnapshotCourse, SnapshotPeriod } from './types.js';

const period = (id: string, termEnd: string | null): SnapshotPeriod => ({
	period: id,
	term: id,
	termStart: null,
	termEnd,
	skywardPercent: null,
	assignments: [],
	weights: null
});

const course = (ends: Record<string, string>, grid: SnapshotCourse['grid'] = {}): SnapshotCourse => ({
	id: '1',
	code: 'MATH',
	name: 'ALG 2 H',
	teacher: '',
	schedule: '',
	missingAssignments: null,
	grid,
	periods: Object.fromEntries(Object.entries(ends).map(([id, end]) => [id, period(id, end)]))
});

describe('schoolYearOf', () => {
	it('runs a school year from august through july', () => {
		expect(schoolYearOf('2026-08-01')).toBe('2026-2027');
		expect(schoolYearOf('2027-07-31')).toBe('2026-2027');
		expect(schoolYearOf('2027-08-01')).toBe('2027-2028');
	});
});

describe('semesterFinished', () => {
	it('is finished the day after the last nine-weeks of the semester ends (rollover week)', () => {
		const c = course({ NW1: '2026-10-16', NW2: '2026-12-18' });
		expect(semesterFinished(c, 'S1', '2026-12-17')).toBe(false);
		expect(semesterFinished(c, 'S1', '2026-12-18')).toBe(false);
		expect(semesterFinished(c, 'S1', '2026-12-19')).toBe(true);
	});

	it('follows the district calendar, not a fixed guess at when semesters end', () => {
		const late = course({ NW2: '2027-01-22' });
		expect(semesterFinished(late, 'S1', '2026-12-28')).toBe(false);
		expect(semesterFinished(late, 'S1', '2027-01-25')).toBe(true);
	});

	it('is finished once the exam has a grade, even before the term end date is known', () => {
		expect(semesterFinished(course({}, { SE1: { raw: '88', percent: 88 } }), 'S1', '2026-12-10')).toBe(true);
		expect(semesterFinished(course({}), 'S1', '2026-12-10')).toBe(false);
	});
});

describe('priorGpaCourses', () => {
	it('leaves the current school year out of historical GPA inputs', () => {
		const history: AcademicHistory = {
			terms: [
				{
					schoolYear: '2024-2025',
					school: 'High School',
					periods: ['S1'],
					courses: [{ name: 'Course', length: 'Year', studentSectionId: 'old', grades: { S1: 90 } }]
				},
				{
					schoolYear: '2025-2026',
					school: 'High School',
					periods: ['S1'],
					courses: [
						{ name: 'Course', length: 'Year', studentSectionId: 'current', grades: { S1: 95 } }
					]
				}
			]
		};

		expect(priorGpaCourses(history, '2025-2026')).toMatchObject([
			{ percent: 90, schoolYear: '2024-2025' }
		]);
	});
});
