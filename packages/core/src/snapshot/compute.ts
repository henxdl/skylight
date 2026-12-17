// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { computeTermGrade, round, wholePercent } from '../grades/calc.js';
import { PLANO_PERIOD_RULES, examInputs, rollUpPeriods } from '../grades/periods.js';
import type { SnapshotCourse, SnapshotPeriod } from './types.js';

const NINE_WEEKS = /^NW\d+$/;

// skyward applies rules the bucket doesn't show, so its figure wins
export function periodPercent(p: SnapshotPeriod): number | null {
	const ours = computeTermGrade(p.assignments, p.weights).percent;
	if (ours == null || p.skywardPercent == null) return ours;
	return Math.abs(round(ours) - p.skywardPercent) > 0.005 ? p.skywardPercent : ours;
}

export interface TeacherOverride {
	calculated: number;
	posted: number;
}

// only trusted once our calc matches skyward's own to the cent, so a misread score can't pass for a hand-posted grade
export function teacherOverride(course: SnapshotCourse, nw: string): TeacherOverride | null {
	const p = course.periods[nw];
	const cell = course.grid[nw];
	if (!p || !cell || cell.percent == null || p.listOnly || p.parseRev == null || p.readRaw !== cell.raw) return null;
	if (p.skywardPercent == null) return null;
	const r = computeTermGrade(p.assignments, p.weights);
	if (r.percent == null || r.unweightedCategories.length || Math.abs(round(r.percent) - p.skywardPercent) > 0.005) return null;
	const dp = cell.raw.trim().split('.')[1]?.length ?? 0;
	const shown = dp === 0 ? wholePercent(r.percent) : round(r.percent, dp);
	return Math.abs(cell.percent - shown) >= 0.5 ? { calculated: round(r.percent), posted: cell.percent } : null;
}

// the posted grade is what reaches the transcript, so it's the one semesters and gpa build on
export const postedPercent = (course: SnapshotCourse, nw: string, p: SnapshotPeriod): number | null =>
	teacherOverride(course, nw)?.posted ?? periodPercent(p);

// every period's percent: nine-weeks, recorded exams, derived S1/S2/FIN
export function coursePeriodPercents(course: SnapshotCourse): Record<string, number | null> {
	const nw: Record<string, number | null> = {};
	for (const [id, p] of Object.entries(course.periods)) {
		if (NINE_WEEKS.test(id)) nw[id] = postedPercent(course, id, p);
	}
	return rollUpPeriods({ ...nw, ...examInputs(course.grid, PLANO_PERIOD_RULES) }, PLANO_PERIOD_RULES);
}
