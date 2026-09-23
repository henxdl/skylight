// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { SkywardError } from '../errors.js';
import { attr, parseHtml, queryAll, queryOne, text } from './dom.js';

// not a data grid like the grade screens, whole year's matrix rendered straight into the page

export interface ScheduleEntry {
	day: string;
	period: string;
	course: string;
	section: string;
	teacher: string;
	room: string;
	term: string;
	startDate: string | null;
	endDate: string | null;
	adjusted: boolean;
}

export interface Schedule {
	days: string[];
	periods: string[];
	entries: ScheduleEntry[];
}

function isoDate(s: string | undefined): string | null {
	const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec((s ?? '').trim());
	return m ? `${m[3]}-${m[1]!.padStart(2, '0')}-${m[2]!.padStart(2, '0')}` : null;
}

// co-taught sections list every teacher in the one cell, newline or semicolon separated
const tidyTeachers = (s: string): string =>
	s
		.split(/\s*[;\n]\s*/)
		.filter(Boolean)
		.join(', ');

// numeric first, lettered periods after
const byPeriod = (a: string, b: string): number => Number(a) - Number(b) || a.localeCompare(b);

export function parseSchedule(html: string): Schedule {
	const doc = parseHtml(html);
	const matrix = queryOne(doc, '#scheduleMatrix');
	if (!matrix) {
		throw new SkywardError('parse', 'Schedule matrix not found on the page.', { step: 'parse:schedule' });
	}

	const days: string[] = [];
	const periods: string[] = [];
	const entries: ScheduleEntry[] = [];

	for (const column of queryAll(matrix, '.matrixColumnLegend')) {
		const day = text(queryOne(column, '.legendHeader')).replace(/^Day:\s*/i, '');
		days.push(day);
		for (const row of queryAll(column, '.primaryMatrixCell')) {
			const period = text(queryOne(row, '.displayPeriodCodeDiv'));
			if (!periods.includes(period)) periods.push(period);
			for (const card of queryAll(row, '.dataMatrixCell')) {
				const cls = card.attribs.class ?? '';
				if (/\bdropped\b/.test(cls)) continue;
				const [course = '', section = '', teacher = '', room = '', term = ''] = queryAll(card, '.matrixCellText').map(
					(t) => text(t)
				);
				if (!course) continue;
				entries.push({
					day,
					period,
					course,
					section,
					teacher: tidyTeachers(teacher),
					room,
					term,
					startDate: isoDate(attr(card, 'data-startdate')),
					endDate: isoDate(attr(card, 'data-enddate')),
					adjusted: /\badjusted\b/.test(cls)
				});
			}
		}
	}
	// document order shifts when a grade level's day starts at period 0 instead of 1
	periods.sort(byPeriod);
	return { days, periods, entries };
}

// sections that ended before the given day, so a cached copy can't show a class that's gone
export function pruneEnded(schedule: Schedule, isoDate: string): Schedule {
	return { ...schedule, entries: schedule.entries.filter((e) => !e.endDate || e.endDate >= isoDate) };
}

export function entriesOn(schedule: Schedule, day: string, isoDate: string): ScheduleEntry[] {
	return schedule.entries
		.filter((e) => e.day === day && (!e.startDate || e.startDate <= isoDate) && (!e.endDate || e.endDate >= isoDate))
		.sort((a, b) => Number(a.period) - Number(b.period));
}

// weekday-labeled rotation (M T W R F, plano isd), weekends null; an A/B rotation district would need a calendar lookup instead
export function weekdayRotationCode(isoDate: string): string | null {
	const dow = new Date(`${isoDate}T00:00:00Z`).getUTCDay();
	return ['', 'M', 'T', 'W', 'R', 'F'][dow] || null;
}
