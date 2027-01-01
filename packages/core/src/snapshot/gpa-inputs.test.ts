// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import type { AcademicHistory } from '../skyward/parse/academic-history.js';
import { classYearOf, currentSchool, gradeLevel, inMiddleSchool, priorGpaCourses, schoolYearOf, semesterFinished } from './gpa-inputs.js';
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

describe('currentSchool', () => {
	const term = (schoolYear: string, school: string) => ({ schoolYear, school, periods: [], courses: [] });
	it('uses this year when history has it, else last high school', () => {
		const h = { terms: [term('2024-2025', 'Plano East Senior High - 010'), term('2025-2026', 'Plano West Senior High - 020')] };
		expect(currentSchool(h, '2026-2027')).toBe('Plano West Senior High - 020');
		expect(currentSchool({ terms: [...h.terms, term('2026-2027', 'Plano Senior High')] }, '2026-2027')).toBe('Plano Senior High');
	});
	it('knows a middle schooler by grade level, or by this year\'s campus when there is none', () => {
		const h = { terms: [term('2025-2026', 'Wilson Middle School')] };
		expect(inMiddleSchool(h, '2026-2027', 8)).toBe(true);
		expect(inMiddleSchool(h, '2026-2027', 9)).toBe(false);
		expect(inMiddleSchool(h, '2025-2026')).toBe(true);
		expect(inMiddleSchool(h, '2026-2027')).toBe(false);
		expect(inMiddleSchool(null, '2026-2027')).toBe(false);
	});

	it('keeps a middle schooler on their campus, but not across a campus change', () => {
		const m = { terms: [term('2025-2026', 'Wilson Middle School')] };
		expect(currentSchool(m, '2026-2027', 8)).toBe('Wilson Middle School');
		expect(currentSchool(m, '2026-2027', 9)).toBeNull();
		expect(currentSchool({ terms: [term('2025-2026', 'Haggard Elementary')] }, '2026-2027', 6)).toBeNull();
		expect(currentSchool(null, '2026-2027')).toBeNull();
	});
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
	const yr = (schoolYear: string, school: string, courses: AcademicHistory['terms'][number]['courses']) => ({ schoolYear, school, periods: ['S1', 'S2'], courses });
	const row = (name: string, S1: number | null, S2: number | null) => ({ name, length: 'YR', studentSectionId: name, grades: { S1, S2, FIN: null } });

	it('averages each year of spanish 1 split over two years into one semester (real 4.32 transcript case)', () => {
		const h: AcademicHistory = {
			terms: [
				yr('2023-2024', 'Rice Middle School', [row('SPANISH 1A', 94, 96)]),
				yr('2024-2025', 'Rice Middle School', [row('SPANISH 1B', 90, null), row('SPANISH 1B', null, 98), row('ALG 1 H', 97, 99)])
			]
		};
		const span = priorGpaCourses(h, null).filter((c) => c.name.startsWith('SPANISH'));
		expect(span.map((c) => [c.schoolYear, c.percent, c.credit])).toEqual([
			['2023-2024', 95, 0.5],
			['2024-2025', 94, 0.5]
		]);
		expect(priorGpaCourses(h, null).filter((c) => c.name === 'ALG 1 H')).toHaveLength(2);
	});

	it('uses the one listed semester as that year, and leaves a one-year spanish 1 or french 2 alone', () => {
		const h: AcademicHistory = {
			terms: [
				yr('2023-2024', 'Rice Middle School', [row('FRENCH 1', null, 88), row('FRENCH 2', 90, 92)]),
				yr('2024-2025', 'Rice Middle School', [row('FRENCH I', 91, 93)]),
				yr('2025-2026', 'Plano West Senior High', [row('SPANISH 1', 80, 84)])
			]
		};
		const r = priorGpaCourses(h, null);
		expect(r.filter((c) => /^FRENCH (1|I)$/.test(c.name)).map((c) => c.percent)).toEqual([88, 92]);
		expect(r.filter((c) => c.name === 'FRENCH 2')).toHaveLength(2);
		expect(r.filter((c) => c.name === 'SPANISH 1').map((c) => c.percent)).toEqual([80, 84]);
	});

	const history: AcademicHistory = {
		terms: [
			{
				schoolYear: '2025-2026',
				school: 'Plano West Senior High',
				periods: ['S1', 'S2'],
				courses: [{ name: 'ALG 2 H', length: 'YR', studentSectionId: '1', grades: { S1: 91, S2: 94, FIN: 93 } }]
			},
			{
				schoolYear: '2026-2027',
				school: 'Plano West Senior High',
				periods: ['S1', 'S2'],
				courses: [{ name: 'PRE-CALC H', length: 'YR', studentSectionId: '2', grades: { S1: 96, S2: null, FIN: null } }]
			}
		]
	};

	it('leaves out the school year still in progress, which also shows up in history once grades post', () => {
		expect(priorGpaCourses(history, '2026-2027').map((c) => c.name)).toEqual(['ALG 2 H', 'ALG 2 H']);
	});

	it('keeps every year when there is no current year to exclude', () => {
		expect(priorGpaCourses(history, null)).toHaveLength(3);
	});

	it('counts a term recorded with only a final grade as one full credit', () => {
		const finalOnly: AcademicHistory = {
			terms: [
				{
					schoolYear: '2023-2024',
					school: 'Plano West Senior High',
					periods: ['FIN'],
					courses: [{ name: 'ART 1', length: 'YR', studentSectionId: '3', grades: { FIN: 100 } }]
				}
			]
		};
		expect(priorGpaCourses(finalOnly, '2026-2027')).toMatchObject([{ name: 'ART 1', percent: 100, credit: 1 }]);
	});
});

describe('classYearOf', () => {
	const term = (schoolYear: string, school: string) => ({ schoolYear, school, periods: [], courses: [] });
	it('counts earlier high school years and ignores middle school', () => {
		const h: AcademicHistory = {
			terms: [term('2024-2025', 'Haggard Middle'), term('2025-2026', 'Plano West Senior High')]
		};
		expect(gradeLevel(h, '2026-2027')).toBe(10);
		expect(classYearOf(h, '2026-2027')).toBe(2029);
	});
	it('puts a student with no high school history in 9th grade, class of 2030', () => {
		const h: AcademicHistory = { terms: [term('2025-2026', 'Haggard Middle')] };
		expect(classYearOf(h, '2026-2027')).toBe(2030);
	});
	it('keeps an 8th grade campus without middle in its name from counting as a high school year', () => {
		const h: AcademicHistory = { terms: [term('2025-2026', 'Wilson MS'), term('2024-2025', 'Schimelpfenig')] };
		expect(classYearOf(h, '2026-2027')).toBe(2030);
	});
	it("doesn't count an 8th grade summer class at a senior high as a high school year (student report)", () => {
		const h: AcademicHistory = {
			terms: [term('2025-2026', 'Haggard Middle'), term('2025-2026', 'Plano Senior High'), term('2024-2025', 'Haggard Middle')]
		};
		expect(gradeLevel(h, '2026-2027')).toBe(9);
		expect(classYearOf(h, '2026-2027')).toBe(2030);
	});
	it('is unknown when history could not be read', () => {
		expect(classYearOf(null, '2026-2027')).toBeNull();
	});
	it('prefers the grade level skyward reports, even with no history', () => {
		expect(classYearOf(null, '2026-2027', 10)).toBe(2029);
		expect(classYearOf({ terms: [] }, '2026-2027', 9)).toBe(2030);
	});
});
