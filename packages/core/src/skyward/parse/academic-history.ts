// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { SkywardError } from '../errors.js';
import { attr, parseHtml, queryAll, queryOne, text } from './dom.js';
import { parseNumber } from './grade-bucket.js';

// grids are already in the page here; unlike browse.ts, the per-grid GetBrowse call just errors

export interface HistoryCourse {
	name: string;
	length: string;
	studentSectionId: string;
	grades: Record<string, number | null>;
}

export interface HistoryTerm {
	schoolYear: string;
	school: string;
	periods: string[];
	courses: HistoryCourse[];
}

export interface AcademicHistory {
	terms: HistoryTerm[];
}

export function parseAcademicHistory(html: string): AcademicHistory {
	const doc = parseHtml(html);
	const grids = queryAll(doc, 'div.browse[id^="StudentGrades-"]');
	if (grids.length === 0) {
		throw new SkywardError('parse', 'No academic history grids found on the page.', {
			step: 'parse:academic-history'
		});
	}

	const terms: HistoryTerm[] = [];
	for (const grid of grids) {
		const heading = text(queryOne(grid, '.sectionHeader__text'));
		const m = /^(\d{4}-\d{4})\s+(.*)$/.exec(heading);
		if (!m) continue;

		// header cells: class, length, then one per period
		const cols = queryAll(queryOne(grid, '.unlockedHeader') ?? grid, '.headerTextDiv').map((h) => text(h));
		const periods = cols.slice(2);

		const courses: HistoryCourse[] = [];
		for (const row of queryAll(grid, 'tr.browseRow')) {
			const cells = queryAll(row, 'td.browseDataCell');
			const link = queryOne(cells[0] ?? row, 'a[data-studentsectionid]');
			const name = text(queryOne(cells[0] ?? row, '.anchorText')) || text(cells[0] ?? null);
			if (!name) continue;
			const grades: Record<string, number | null> = {};
			periods.forEach((p, i) => {
				grades[p] = parseNumber(text(cells[i + 2] ?? null));
			});
			courses.push({
				name,
				length: text(cells[1] ?? null),
				studentSectionId: attr(link, 'data-studentsectionid') ?? '',
				grades
			});
		}
		terms.push({ schoolYear: m[1]!, school: m[2]!.trim(), periods, courses });
	}
	return { terms };
}
