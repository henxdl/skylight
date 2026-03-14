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
