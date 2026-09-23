// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { currentGrade, parseStudentGrades } from './student-grades.js';

const P = 'StudentGrades-9';

const header = (i: number, label: string) =>
	`<td><div id="${P}_unlockedHeaderColumn_${i}"><div id="${P}_unlockedHeaderColumnText_${i}"><div>${label}</div></div></div></td>`;

const classCell = (row: number, id: string, name: string, sched: string) =>
	`<td id="${P}_row${row}_col0"><div><a data-studentsectionid="${id}" data-studentsectionid_securityhash="SH${id}" ` +
	`data-coursedescription="${name}" data-coursecode="C${id}"><span class="boldFont">${name}</span>` +
	`<span class="fivetoppadding">${sched}</span></a></div></td>`;

const gradeCell = (row: number, bucket: string, value: string) =>
	value === ''
		? `<td id="${P}_row${row}_col2" data-primarykey="${bucket}"><div></div></td>`
		: `<td id="${P}_row${row}_col2" data-primarykey="${bucket}"><div>` +
			`<a data-student-grade-bucket-id="${bucket}" data-student-grade-bucket-id-hash="BH${bucket}">` +
			`<span class="anchorText">${value}</span><span class="ariadescription">Opens Details Panel</span></a></div></td>`;

const row = (n: number, cells: string) => `<tr id="${P}_unlockedRow${n}">${cells}</tr>`;
const lockedRow = (n: number) => `<tr id="${P}_lockedRow${n}"><td id="${P}_row${n}_col0">mirror</td></tr>`;

const HTML = `<div>
<table><tr id="${P}_unlockedHeaderRow">${[
	'Class',
	'Missing Assignments',
	'NW1',
	'NW2',
	'S1'
].map((l, i) => header(i, l)).join('')}</tr></table>
<table>
${row(0, classCell(0, '100', 'BIOLOGY', 'Period 2 - Year') + '<td id="' + P + '_row0_col1">2</td>' + gradeCell(0, '1', '91.5') + gradeCell(0, '2', '') + gradeCell(0, '3', 'A-'))}
${row(1, classCell(1, '101', 'ART', 'Period 5 - Sem') + '<td id="' + P + '_row1_col1"></td>' + gradeCell(1, '4', '100') + gradeCell(1, '5', '') + gradeCell(1, '6', ''))}
${lockedRow(0)}${lockedRow(1)}
</table></div>`;

describe('parseStudentGrades', () => {
	const table = parseStudentGrades(HTML);

	it('reads grading periods from the header, after Class and Missing Assignments', () => {
		expect(table.periods).toEqual(['NW1', 'NW2', 'S1']);
	});

	it('produces one entry per course and ignores the mirrored locked rows', () => {
		expect(table.courses.map((c) => c.name)).toEqual(['BIOLOGY', 'ART']);
	});

	it('extracts course identity, schedule and drill-down handles', () => {
		expect(table.courses[0]).toMatchObject({
			studentSectionId: '100',
			studentSectionHash: 'SH100',
			courseCode: 'C100',
			scheduleLabel: 'Period 2 - Year',
			missingAssignments: 2
		});
	});

	it('maps each grade cell to its period; empty cells are absent', () => {
		const bio = table.courses[0]!;
		expect(Object.keys(bio.grades)).toEqual(['NW1', 'S1']);
		expect(bio.grades.NW1).toEqual({ raw: '91.5', percent: 91.5, bucketId: '1', bucketHash: 'BH1', postData: null });
		expect(bio.grades.S1).toMatchObject({ raw: 'A-', percent: null });
		expect(table.courses[1]!.missingAssignments).toBeNull();
	});

	it('picks the latest graded period', () => {
		expect(currentGrade(table, table.courses[0]!)?.period).toBe('S1');
		expect(currentGrade(table, table.courses[1]!)?.period).toBe('NW1');
	});

	it('fails loudly on a page that is not the grades grid', () => {
		expect(() => parseStudentGrades('<html><body>Please sign in</body></html>')).toThrow(/header row not found/);
	});
});
