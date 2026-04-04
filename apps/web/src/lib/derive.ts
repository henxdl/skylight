import {
	PLANO_PERIOD_RULES,
	examInputs,
	applyWhatIf,
	computeTermGrade,
	gradeHistory,
	rollUpPeriods,
	type HistoryPoint,
	type Snapshot,
	type SnapshotAssignment,
	type SnapshotCourse,
	type TermResult,
	type WhatIf
} from '@skylight/core';

export type CourseWhatIf = Record<string, Partial<WhatIf<SnapshotAssignment>>>;

export interface PeriodView {
	percent: number | null;
	term: TermResult | null;
	items: SnapshotAssignment[];
	history: HistoryPoint[];
}

const NINE_WEEKS = /^NW\d+$/;
export const isNineWeeks = (p: string) => NINE_WEEKS.test(p);


export function latestPeriod(snap: Snapshot): string {
	const withData = snap.gridPeriods.filter((p) => snap.courses.some((c) => c.periods[p]));
	return withData.at(-1) ?? snap.gridPeriods[0] ?? 'NW1';
}

export function periodView(course: SnapshotCourse, period: string, wi: CourseWhatIf = {}): PeriodView {
	if (isNineWeeks(period)) {
		const p = course.periods[period];
		if (!p) return { percent: null, term: null, items: [], history: [] };
		const items = applyWhatIf(p.assignments, wi[period] ?? {});
		const term = computeTermGrade(items, p.weights);
		return { percent: term.percent, term, items, history: gradeHistory(items, p.weights) };
	}
	return { percent: null, term: null, items: [], history: [] };
}

export function courseGrade(course: SnapshotCourse, period: string, wi?: CourseWhatIf): number | null {
	return periodView(course, period, wi).percent;
}


export function fmtDate(iso: string | null): string {
	if (!iso) return "–";
	return new Date(iso).toLocaleDateString();
}
export const fmtPct = (n: number | null | undefined, dp = 1) => (n == null ? '–' : `${n.toFixed(dp)}%`);
export const fmtPts = (n: number | null) => (n == null ? '–' : String(Math.round(n * 100) / 100));

export function periodLabel(p: string): string {
	if (/^NW\d/.test(p)) return `Nine weeks ${p.slice(2)}`;
	return { S1: 'Semester 1', S2: 'Semester 2', FIN: 'Final grade' }[p] ?? p;
}

export function prettyCourse(name: string): string {
	return name;
}




