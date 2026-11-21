// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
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
			noCount: false,
			missing: false
		});
	});

	it('leaves ungraded assignments and empty categories null rather than zero', () => {
		expect(cats[1]).toMatchObject({ percent: null, earned: null, possible: null });
		expect(cats[1]!.assignments[0]).toMatchObject({ name: 'Quiz | Cells', percent: null, earned: null, possible: null, attempts: null });
	});

	// aide periods have no rows, this crashed a real guest sync
	it('returns no categories for a grid with no assignment rows at all, instead of throwing', () => {
		expect(
			parseBucketAssignments(
				'<table><thead><tr><th>Description</th></tr></thead><tbody></tbody></table>'
			)
		).toEqual([]);
	});
});

describe('flagged assignments', () => {
	const rows = parseBucketAssignments(FLAGGED_ASSIGNMENTS_HTML)[0]!.assignments;
	const by = (name: string) => rows.find((a) => a.name === name)!;

	it('marks rows that carry Skyward\'s icon, whatever they mean', () => {
		expect(rows.map((a) => [a.name, a.flagged])).toEqual([
			['Biome Presentations', false],
			['Test cover EC', true],
			['Unit 1 Test', true],
			['Unit 2 Test FRQ', false]
		]);
	});

	it('never decides No Count from the icon alone', () => {
		expect(rows.every((a) => a.noCount === false)).toBe(true);
	});

	it('keeps the form that opens the details popup', () => {
		expect(by('Test cover EC').detailsForm).toMatchObject({
			module: 'Gradebook',
			object: 'Assignment',
			screen: 'StudentAssignmentDetailsPopupStudentAccess',
			assignmentId: '22',
			studentGradeBucketId: '901'
		});
	});

	it('leaves a blank No Count row ungraded, just like a pending one, so it never reaches the average', () => {
		expect(by('Test cover EC')).toMatchObject({ earned: null, possible: null });
		expect(by('Unit 2 Test FRQ')).toMatchObject({ earned: null, possible: null, flagged: false });
	});
});

describe('parseAssignmentDetails', () => {
	it('reads a checked No Count box', () => {
		expect(parseAssignmentDetails(detailsPopup({ noCount: true }))).toEqual({ noCount: true, missing: false, dropped: false });
	});

	it('tells No Count apart from the other flags that share its icon', () => {
		expect(parseAssignmentDetails(detailsPopup({ missing: true }))).toEqual({ noCount: false, missing: true, dropped: false });
		expect(parseAssignmentDetails(detailsPopup({ dropped: true }))).toEqual({ noCount: false, missing: false, dropped: true });
	});

	it('is all false when nothing is ticked, or the popup is not what we expect', () => {
		expect(parseAssignmentDetails(detailsPopup({}))).toEqual({ noCount: false, missing: false, dropped: false });
		expect(parseAssignmentDetails('<div>Session expired</div>')).toEqual({ noCount: false, missing: false, dropped: false });
	});

	it('reads No Count even when another flag is also ticked on the same assignment', () => {
		expect(parseAssignmentDetails(detailsPopup({ noCount: true, dropped: true }))).toEqual({ noCount: true, missing: false, dropped: true });
	});
});

describe('parseCategoryWeights', () => {
	it('maps columns by header label; blank adjusted values stay null', () => {
		expect(parseCategoryWeights(WEIGHTS_HTML)).toEqual([
			{ category: 'Major Grades', weightPercent: 60, adjustedWeight: 100, percentEarned: 90 },
			{ category: 'Minor Grades', weightPercent: 40, adjustedWeight: null, percentEarned: null }
		]);
	});

	it('fails loudly on the wrong table', () => {
		expect(() => parseCategoryWeights('<table></table>')).toThrow(/weights table not found/);
	});
});
