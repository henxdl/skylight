import { describe, expect, it } from 'vitest';
import {
	parseAssignmentDetails,
	parseBucketAssignments,
	parseBucketHeader,
	parseCategoryWeights,
	parseNumber,
	parsePoints,
	parseUsDate
} from './grade-bucket.js';
import { ASSIGNMENTS_HTML, FLAGGED_ASSIGNMENTS_HTML, HEADER_HTML, WEIGHTS_HTML, detailsPopup } from '../testing/bucket-fixtures.js';

describe('helpers', () => {
	it('parses numbers, dates and points', () => {
		expect(parseNumber('1,234.50 %')).toBe(1234.5);
		expect(parseNumber('')).toBeNull();
		expect(parseNumber('n/a')).toBeNull();
		expect(parseUsDate('8/9/2026')).toBe('2026-08-09');
		expect(parseUsDate('soon')).toBeNull();
		expect(parsePoints('94.5 / 100.00')).toEqual({ earned: 94.5, possible: 100 });
		expect(parsePoints('')).toEqual({ earned: null, possible: null });
	});
});

describe('parseBucketHeader', () => {
	it('reads course, teacher, term, dates, grade and the calculation form', () => {
		expect(parseBucketHeader(HEADER_HTML)).toEqual({
			course: 'BIOLOGY H',
			teacher: 'J Pork',
			scheduleLabel: 'Period 2 - Year',
			term: 'NW1',
			termStart: '2026-08-11',
			termEnd: '2026-10-09',
			gradeRaw: '91',
			percent: 91.25,
			calculationForm: {
				clickAction: 'progressreport.viewGradeBucketCalculation',
				screen: 'GradeBucketCalculationDetailsStudentAccess',
				studentGradeBucketIdHash: 'HASH1',
				studentGradeBucketId: '777'
			}
		});
	});

	it('fails loudly when the fragment is something else', () => {
		expect(() => parseBucketHeader('<div>error</div>')).toThrow(/header not found/);
	});
});

describe('parseBucketAssignments', () => {
	const cats = parseBucketAssignments(ASSIGNMENTS_HTML);

	it('groups assignments under their category header rows', () => {
		expect(cats.map((c) => [c.name, c.assignments.length])).toEqual([
			['Major Grades', 2],
			['Minor Grades', 1]
		]);
		expect(cats[0]).toMatchObject({ percent: 90, earned: 180, possible: 200 });
	});

	it('parses graded assignments with ids, dates, points and attempts', () => {
		expect(cats[0]!.assignments[0]).toEqual({
			name: 'Unit 1 Test',
			dueDate: '2026-08-19',
			percent: 90,
			earned: 90,
			possible: 100,
			attempts: 1,
			assignmentId: '11',
			assignmentIdHash: 'AH11',
			flagged: false,
			detailsForm: { assignmentId: '11', assignmentIdHash: 'AH11' },
			noCount: false
		});
	});

	it('leaves ungraded assignments and empty categories null rather than zero', () => {
		expect(cats[1]).toMatchObject({ percent: null, earned: null, possible: null });
		expect(cats[1]!.assignments[0]).toMatchObject({ name: 'Quiz | Cells', percent: null, earned: null, possible: null, attempts: null });
	});
});



