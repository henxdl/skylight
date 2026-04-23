import { describe, expect, it } from 'vitest';
import type { SnapshotCourse } from './types.js';
import { priorGpaCourses, semesterFinished } from './gpa-inputs.js';

const c = (termEnd: string | null, exam: number | null): SnapshotCourse => ({
	id: 'course',
	code: '',
	name: 'Course',
	teacher: '',
	schedule: '',
	missingAssignments: null,
	grid: { SE1: { raw: '', percent: exam } },
	periods: {
		NW2: {
			period: 'NW2',
			term: '',
			termStart: null,
			termEnd,
			skywardPercent: null,
			assignments: [],
			weights: null
		}
	}
});

describe('semesterFinished', () => {
	it('uses the last nine-weeks end date, or a posted exam grade', () => {
		expect(semesterFinished(c('2026-01-15', null), 'S1', '2026-01-15')).toBe(false);
		expect(semesterFinished(c('2026-01-15', null), 'S1', '2026-01-16')).toBe(true);
		expect(semesterFinished(c(null, 85), 'S1', '2026-01-15')).toBe(true);
	});
});

describe('priorGpaCourses', () => {
	it('leaves the current school year out of historical GPA inputs', () => {
		const history = {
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
