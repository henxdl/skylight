// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { attr, parseHtml, queryAll } from './dom.js';

// the student information card ships its fields as a json attribute, label/value pairs

export interface StudentInfo {
	gradeLevel: number | null;
}

export function parseStudentInfo(html: string): StudentInfo {
	for (const el of queryAll(parseHtml(html), 'sky-labeleddatalist[data-labeled-data]')) {
		let rows: unknown;
		try {
			rows = JSON.parse(attr(el, 'data-labeled-data') ?? '');
		} catch {
			continue;
		}
		if (!Array.isArray(rows)) continue;
		const row = rows.find((r) => r?.labelText === 'Grade Level');
		// 0 and negatives are pre-k style levels, not a high school class
		const n = Number.parseInt(String(row?.dataText ?? ''), 10);
		if (row) return { gradeLevel: Number.isFinite(n) && n > 0 ? n : null };
	}
	return { gradeLevel: null };
}
