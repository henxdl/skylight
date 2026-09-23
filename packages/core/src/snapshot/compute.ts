// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { computeTermGrade } from '../grades/calc.js';
import { PLANO_PERIOD_RULES, examInputs, rollUpPeriods } from '../grades/periods.js';
import type { SnapshotCourse } from './types.js';

const NINE_WEEKS = /^NW\d+$/;

// every period's percent: computed nine-weeks, recorded exams, derived S1/S2/FIN
export function coursePeriodPercents(course: SnapshotCourse): Record<string, number | null> {
	const nw: Record<string, number | null> = {};
	for (const [id, p] of Object.entries(course.periods)) {
		if (NINE_WEEKS.test(id)) nw[id] = computeTermGrade(p.assignments, p.weights).percent;
	}
	return rollUpPeriods({ ...nw, ...examInputs(course.grid, PLANO_PERIOD_RULES) }, PLANO_PERIOD_RULES);
}
