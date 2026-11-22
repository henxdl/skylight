// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { computeTermGrade, round } from '../grades/calc.js';
import { PLANO_PERIOD_RULES, examInputs, rollUpPeriods } from '../grades/periods.js';
import type { SnapshotCourse, SnapshotPeriod } from './types.js';

const NINE_WEEKS = /^NW\d+$/;

// skyward applies rules the bucket doesn't show, so its figure wins
export function periodPercent(p: SnapshotPeriod): number | null {
	const ours = computeTermGrade(p.assignments, p.weights).percent;
	if (ours == null || p.skywardPercent == null) return ours;
	return Math.abs(round(ours) - p.skywardPercent) > 0.005 ? p.skywardPercent : ours;
}

// every period's percent: nine-weeks, recorded exams, derived S1/S2/FIN
export function coursePeriodPercents(course: SnapshotCourse): Record<string, number | null> {
	const nw: Record<string, number | null> = {};
	for (const [id, p] of Object.entries(course.periods)) {
		if (NINE_WEEKS.test(id)) nw[id] = periodPercent(p);
	}
	return rollUpPeriods({ ...nw, ...examInputs(course.grid, PLANO_PERIOD_RULES) }, PLANO_PERIOD_RULES);
}
