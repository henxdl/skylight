// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { SkywardError } from '../errors.js';
import { parseHtml, queryAll, queryOne, text } from './dom.js';
import { parseNumber } from './grade-bucket.js';

// three pieces: the year-to-date grid, the totals strip on the screen, and the legend dialog that decodes codes like ADN

export interface AttendanceMark {
	period: string;
	code: string;
	type: string;
	reason: string | null;
}

export interface AttendanceDay {
	id: string;
	date: string;
	weekday: string;
	marks: AttendanceMark[];
}

export interface AttendanceTotals {
	daysAbsent: number | null;
	daysExcused: number | null;
	daysUnexcused: number | null;
	daysOther: number | null;
	tardies: number | null;
}

export interface AttendanceLegend {
	types: Record<string, string>;
	reasons: Record<string, string>;
}

export interface AttendanceData {
	days: AttendanceDay[];
	totals: AttendanceTotals;
	legend: AttendanceLegend;
}

function parseDayLabel(s: string): { date: string; weekday: string } | null {
	const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s*(\w*)/.exec(s.trim());
	if (!m) return null;
	return { date: `${m[3]}-${m[1]!.padStart(2, '0')}-${m[2]!.padStart(2, '0')}`, weekday: m[4] ?? '' };
}

export function parseAttendanceGrid(html: string): AttendanceDay[] {
	const doc = parseHtml(html);
	const header = queryOne(doc, '.unlockedHeader');
	if (!header) {
		throw new SkywardError('parse', 'Attendance grid header not found.', { step: 'parse:attendance' });
	}
	// header cells are date then one per period, row cells line up positionally
	const periods = queryAll(header, '.headerTextDiv')
		.map((h) => text(h))
		.slice(1);

	const days: AttendanceDay[] = [];
	for (const row of queryAll(doc, 'tr.browseRow')) {
		const day = parseDayLabel(text(queryOne(row, 'td.column0 .visualLabel')));
		if (!day) continue;
		const cells = queryAll(row, 'td.browseDataCell').slice(1);
		const marks: AttendanceMark[] = [];
		cells.forEach((cell, i) => {
			const code = text(cell);
			if (!code) return;
			const [type = code, reason] = code.split(/\s+-\s+/);
			marks.push({ period: periods[i] ?? String(i), code, type, reason: reason ?? null });
		});
		days.push({ id: row.attribs['data-targetid'] ?? `${day.date}`, ...day, marks });
	}
	return days;
}

export function parseAttendanceTotals(screenHtml: string): AttendanceTotals {
	const doc = parseHtml(screenHtml);
	const labels = queryAll(doc, '.fivetoppadding .visualLabel');
	const byLabel = new Map<string, number | null>();
	for (let i = 0; i + 1 < labels.length; i++) {
		const label = text(labels[i]!);
		if (labels[i]!.attribs.class?.includes('boldFont')) byLabel.set(label, parseNumber(text(labels[i + 1]!)));
	}
	return {
		daysAbsent: byLabel.get('Days Absent') ?? null,
		daysExcused: byLabel.get('Days Excused') ?? null,
		daysUnexcused: byLabel.get('Days Unexcused') ?? null,
		daysOther: byLabel.get('Days Other') ?? null,
		tardies: byLabel.get('Tardy Count') ?? null
	};
}

export function parseAttendanceLegend(html: string): AttendanceLegend {
	const doc = parseHtml(html);
	const legend: AttendanceLegend = { types: {}, reasons: {} };
	// headings and their options are siblings, walked in document order
	let target: Record<string, string> | null = null;
	for (const node of queryAll(doc, '.sectionHeader__text, .legendOptions')) {
		if (node.attribs.class?.includes('sectionHeader__text')) {
			const heading = text(node);
			target = /reason/i.test(heading) ? legend.reasons : /type/i.test(heading) ? legend.types : null;
			continue;
		}
		const code = text(queryOne(node, '.legendLeft'));
		if (target && code) target[code] = text(queryOne(node, '.legendRight'));
	}
	return legend;
}
