// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { SkywardError } from '../errors.js';
import { attr, parseHtml, queryAll, queryOne, text } from './dom.js';

// the StudentGrades grid: class cell, missing-assignments cell, then one cell per period; lockedRowN rows just mirror the class cell

export interface GradeCell {
	raw: string;
	percent: number | null;
	bucketId: string;
	bucketHash: string | null;
	// the anchor's data-postdata, the exact form skyward POSTs to open the grade-bucket panel
	postData: Record<string, string> | null;
}

export interface CourseGrades {
	studentSectionId: string;
	studentSectionHash: string | null;
	courseCode: string;
	name: string;
	scheduleLabel: string;
	missingAssignments: number | null;
	grades: Record<string, GradeCell>;
}

export interface StudentGradesTable {
	periods: string[];
	courses: CourseGrades[];
}

function parsePostData(raw: string | undefined): Record<string, string> | null {
	if (!raw) return null;
	try {
		const v: unknown = JSON.parse(raw);
		if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
		const out: Record<string, string> = {};
		for (const [k, val] of Object.entries(v)) out[k] = typeof val === 'string' ? val : JSON.stringify(val);
		return out;
	} catch {
		return null;
	}
}

const num = (s: string): number | null => {
	const n = Number(s);
	return s.trim() !== '' && Number.isFinite(n) ? n : null;
};

export function parseStudentGrades(html: string): StudentGradesTable {
	const doc = parseHtml(html);

	const headers = queryAll(doc, '[id*="_unlockedHeaderColumnText_"]').map(
		(e) => text(e)
	);
	// first two headers are "Class" and "Missing Assignments", rest are grading periods
	if (headers.length < 3 || headers[0] !== 'Class') {
		throw new SkywardError('parse', 'StudentGrades header row not found.', {
			step: 'parse:student-grades',
			snippet: html.slice(0, 200)
		});
	}
	const periods = headers.slice(2);

	const courses: CourseGrades[] = [];
	for (const row of queryAll(doc, 'tr[id*="_unlockedRow"]')) {
		const cells = queryAll(row, ':scope > td').filter((c) => (c.attribs.id ?? '').includes('_row'));
		const classCell = cells[0];
		const anchor = classCell ? queryOne(classCell, 'a[data-studentsectionid]') : null;
		if (!classCell || !anchor) continue;

		const gradeCells = cells.slice(2);
		const grades: Record<string, GradeCell> = {};
		gradeCells.forEach((cell, i) => {
			const period = periods[i];
			const raw = text(queryOne(cell, '.anchorText'));
			const bucketId = attr(queryOne(cell, 'a[data-student-grade-bucket-id]'), 'data-student-grade-bucket-id');
			if (!period || raw === '' || !bucketId) return;
			grades[period] = {
				raw,
				percent: num(raw),
				bucketId,
				bucketHash:
					attr(queryOne(cell, 'a[data-student-grade-bucket-id]'), 'data-student-grade-bucket-id-hash') ?? null,
				postData: parsePostData(attr(queryOne(cell, 'a[data-student-grade-bucket-id]'), 'data-postdata'))
			};
		});

		const missing = cells[1] ? num(text(cells[1])) : null;
		courses.push({
			studentSectionId: anchor.attribs['data-studentsectionid'] ?? '',
			studentSectionHash: anchor.attribs['data-studentsectionid_securityhash'] ?? null,
			courseCode: anchor.attribs['data-coursecode'] ?? '',
			name: anchor.attribs['data-coursedescription'] ?? text(queryOne(classCell, '.boldFont')),
			scheduleLabel: text(queryOne(classCell, '.fivetoppadding')),
			missingAssignments: missing,
			grades
		});
	}

	if (courses.length === 0) {
		throw new SkywardError('parse', 'StudentGrades grid contained no course rows.', {
			step: 'parse:student-grades'
		});
	}
	return { periods, courses };
}

// last period in display order with a numeric grade
export function currentGrade(
	table: StudentGradesTable,
	course: CourseGrades
): { period: string; cell: GradeCell } | null {
	for (let i = table.periods.length - 1; i >= 0; i--) {
		const period = table.periods[i]!;
		const cell = course.grades[period];
		if (cell) return { period, cell };
	}
	return null;
}
