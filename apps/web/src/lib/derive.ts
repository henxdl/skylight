// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { letter } from './color';
import {
	PLANO_PERIOD_RULES,
	examInputs,
	applyWhatIf,
	isDualCredit,
	computeTermGrade,
	gradeHistory,
	labelSemester,
	postedPercent,
	periodOf,
	rollUpPeriods,
	round,
	teacherOverride,
	termDates,
	wholePercent,
	type AddedCourse,
	type GpaCourse,
	type HistoryPoint,
	type Snapshot,
	type SnapshotAssignment,
	type SnapshotCourse,
	type TeacherOverride,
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

export function selectablePeriods(snap: Snapshot): string[] {
	const withData = new Set(snap.courses.flatMap((c) => Object.keys(c.periods)));
	const derived = PLANO_PERIOD_RULES.derived
		.filter((d) => d.average.some((p) => withData.has(p) || derived_has(d.id, withData)))
		.map((d) => d.id);
	return [...snap.gridPeriods.filter((p) => withData.has(p)), ...derived];
}
function derived_has(id: string, withData: Set<string>): boolean {
	const rule = PLANO_PERIOD_RULES.derived.find((d) => d.id === id);
	return !!rule && rule.average.some((p) => withData.has(p) || derived_has(p, withData));
}

export function latestPeriod(snap: Snapshot): string {
	const withData = snap.gridPeriods.filter((p) => snap.courses.some((c) => c.periods[p]));
	return withData.at(-1) ?? snap.gridPeriods[0] ?? 'NW1';
}

// whole-grade what-ifs from the gpa page, keyed by period id (NW1, SE1)
export type PeriodOverrides = Record<string, number>;

export type ExtraLevel = 'regular' | 'honors' | 'ap';

export interface ExtraCourse {
	id: string;
	label: string;
	level: ExtraLevel;
}

const LEVEL_TAG: Record<ExtraLevel, string> = { regular: '', honors: ' Honors', ap: ' AP' };

// the gpa config reads weighting from the name, so the level goes into it
export function extraCourse(x: ExtraCourse): SnapshotCourse {
	const name = `${x.label.trim() || 'New course'}${LEVEL_TAG[x.level]}`;
	return { id: x.id, code: '', name, teacher: '', schedule: '', missingAssignments: null, grid: {}, periods: {} };
}

export const addedName = (x: Pick<AddedCourse, 'label' | 'level'>): string => `${x.label.trim() || 'New class'}${LEVEL_TAG[x.level]}`;

// a passing letter is the middle of its band, F is just under the 70 cutoff since any F is 0 gpa points
export const LETTER_PCT: Readonly<Record<string, number>> = { A: 95, B: 85, C: 75, F: 69 };
const MAX_TYPED = 110;

// null when empty, undefined when it can't be read
export function readGrade(raw: string): number | null | undefined {
	const t = raw.trim().toUpperCase();
	if (!t) return null;
	const l = /^([ABCF])[+-]?$/.exec(t)?.[1];
	if (l) return LETTER_PCT[l];
	const n = Number(t.replace(/%$/, ''));
	return Number.isFinite(n) && n >= 0 && n <= MAX_TYPED ? n : undefined;
}

const sameName = (s: string): string => s.trim().replace(/\s+/g, ' ').toUpperCase();

// a skyward class the student also added by hand is left to the added one, so nothing counts twice
export function skywardCourses(courses: readonly SnapshotCourse[], added: readonly AddedCourse[]): SnapshotCourse[] {
	if (!added.length) return [...courses];
	const mine = new Set(added.map((x) => sameName(x.label)).filter(Boolean));
	return courses.filter((c) => !mine.has(sameName(c.name)));
}

export function addedGpaCourses(added: readonly AddedCourse[], now: Semester): Array<GpaCourse & { id: string; label: string; sem: Semester; percent: number }> {
	return added.flatMap((x) =>
		(['S1', 'S2'] as const).flatMap((sem) => {
			const percent = x[sem];
			if (percent == null) return [];
			return [{ id: x.id, label: x.label.trim() || 'New class', name: addedName(x), sem, percent, credit: 0.5, finished: sem === 'S1' && now === 'S2' }];
		})
	);
}

export function emptyDualCredit(snap: Snapshot, added: readonly AddedCourse[]): SnapshotCourse[] {
	const sem = currentSemester(snap);
	return skywardCourses(visibleCourses(snap), added).filter((c) => isDualCredit(c.name) && (courseGrade(c, sem) ?? c.grid[sem]?.percent ?? null) == null);
}

// a class that showed up after reordering isn't in the order yet, it goes last
export function inOrder<T extends { id: string }>(rows: readonly T[], order: readonly string[]): T[] {
	const at = new Map(order.map((id, i) => [id, i]));
	const rank = (r: T, i: number) => at.get(r.id) ?? order.length + i;
	return rows.map((r, i) => ({ r, k: rank(r, i) })).sort((a, b) => a.k - b.k).map((e) => e.r);
}

export function moveId(ids: readonly string[], id: string, to: number): string[] {
	const out = ids.filter((x) => x !== id);
	out.splice(Math.max(0, Math.min(to, out.length)), 0, id);
	return out;
}

export function periodView(course: SnapshotCourse, period: string, wi: CourseWhatIf = {}, ov: PeriodOverrides = {}): PeriodView {
	if (isNineWeeks(period)) {
		const p = course.periods[period];
		const typed = ov[period];
		if (!p) return { percent: typed ?? null, term: null, items: [], history: [] };
		const w = wi[period] ?? {};
		const items = applyWhatIf(p.assignments, w);
		const term = computeTermGrade(items, p.weights);
		return { percent: typed ?? (wiEdited({ [period]: w }) ? term.percent : postedPercent(course, period, p)), term, items, history: gradeHistory(items, p.weights) };
	}
	const inputs: Record<string, number | null> = {};
	const items: SnapshotAssignment[] = [];
	// a nine-weeks with no assignments yet can still be filled in by an override
	for (const p of new Set([...Object.keys(course.periods), ...Object.keys(ov).filter(isNineWeeks)])) {
		const v = periodView(course, p, wi, ov);
		inputs[p] = v.percent;
		const rule = PLANO_PERIOD_RULES.derived.find((d) => d.id === period);
		if (rule && flatten(rule.average).includes(p)) items.push(...v.items);
	}
	const exams = examInputs(course.grid, PLANO_PERIOD_RULES);
	for (const k of Object.keys(exams)) if (ov[k] != null) exams[k] = ov[k]!;
	// a semester typed in directly stands as is, and the final still rolls up from it
	const typed = Object.fromEntries(PLANO_PERIOD_RULES.derived.filter((d) => ov[d.id] != null).map((d) => [d.id, ov[d.id]!]));
	const rules = Object.keys(typed).length ? { ...PLANO_PERIOD_RULES, derived: PLANO_PERIOD_RULES.derived.filter((d) => !(d.id in typed)) } : PLANO_PERIOD_RULES;
	const percent = rollUpPeriods({ ...inputs, ...exams, ...typed }, rules)[period] ?? null;
	return { percent, term: null, items, history: [] };
}
function flatten(ids: readonly string[]): string[] {
	return ids.flatMap((id) => {
		const r = PLANO_PERIOD_RULES.derived.find((d) => d.id === id);
		return r ? flatten(r.average) : [id];
	});
}

export function courseGrade(course: SnapshotCourse, period: string, wi?: CourseWhatIf, ov?: PeriodOverrides): number | null {
	return periodView(course, period, wi, ov).percent;
}

export const wiEdited = (wi?: CourseWhatIf | null): boolean =>
	!!wi && Object.values(wi).some((p) => !!p && (Object.keys(p.edits ?? {}).length > 0 || !!p.deleted?.length || !!p.added?.length));
export const ovEdited = (ov?: PeriodOverrides | null): boolean => !!ov && Object.keys(ov).length > 0;

const FROM_GRID = new Set(['SE1', 'SE2', 'FIN']);

// exams and the final are skyward's own until a what-if touches the class, then the final rolls up from the what-if semesters
export function gridGrade(course: SnapshotCourse, col: string, wi?: CourseWhatIf, ov?: PeriodOverrides): number | null {
	if (/^SE\d$/.test(col)) return ov?.[col] ?? course.grid[col]?.percent ?? null;
	if (FROM_GRID.has(col) && !wiEdited(wi) && !ovEdited(ov)) return course.grid[col]?.percent ?? null;
	return courseGrade(course, col, wi, ov);
}

// plano is on central time, so "today" has to be the district's date, not wherever the browser is
const DISTRICT_TZ = 'America/Chicago';
export const isoToday = () => new Date().toLocaleDateString('en-CA', { timeZone: DISTRICT_TZ });
export const districtDate = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: DISTRICT_TZ });
export const daysBetween = (a: string, b: string) =>
	Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

// day headers for the activity feed: Today, Yesterday, then weekday and date
export function dayLabel(dateIso: string): string {
	const diff = daysBetween(dateIso, isoToday());
	if (diff === 0) return 'Today';
	if (diff === 1) return 'Yesterday';
	const d = new Date(`${dateIso}T00:00:00`);
	const opts: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric' };
	if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
	return d.toLocaleDateString(undefined, opts);
}

export function fmtDate(iso: string | null): string {
	if (!iso) return '–';
	const [y, m, d] = iso.split('-');
	return `${Number(m)}/${Number(d)}/${y}`;
}
export const fmtNum = (n: number, dp: number): string => (dp === 0 ? wholePercent(n) : n).toFixed(dp);
export const fmtPct = (n: number | null | undefined, dp = 1) => (n == null ? '–' : `${fmtNum(n, dp)}%`);
export const fmtPts = (n: number | null) => (n == null ? '–' : String(Math.round(n * 100) / 100));
// one rounding for a class's period grade everywhere it shows, the grades table's whole percents
export const GRADE_DP = 0;
export const fmtGrade = (n: number | null | undefined) => fmtPct(n, GRADE_DP);
export const shownGrade = (n: number | null | undefined): number | null => (n == null ? null : GRADE_DP === 0 ? wholePercent(n) : round(n, GRADE_DP));
export const fmtDelta = (d: number, dp = GRADE_DP) => `${d > 0 ? '+' : d < 0 ? '−' : '±'}${Math.abs(d).toFixed(dp)}`;

export function overrideOf(course: SnapshotCourse, period: string, wi?: CourseWhatIf, ov?: PeriodOverrides): TeacherOverride | null {
	const w = wi?.[period];
	if (!isNineWeeks(period) || ov?.[period] != null || (w && wiEdited({ [period]: w }))) return null;
	return teacherOverride(course, period);
}

export const overrideNote = (o: TeacherOverride): string => `Calculated ${fmtPct(o.calculated, 2)}, teacher posted ${fmtPct(o.posted, Number.isInteger(o.posted) ? 0 : 2)}`;

export function periodLabel(p: string): string {
	if (/^NW\d/.test(p)) return `Nine weeks ${p.slice(2)}`;
	return { S1: 'Sem 1', S2: 'Sem 2', FIN: 'Final grade' }[p] ?? p;
}
// labels say Sem 1, sentences spell it out
export const periodName = (p: string): string => ({ S1: 'Semester 1', S2: 'Semester 2', FIN: 'the final grade' })[p] ?? periodLabel(p);

export function prettyCourse(name: string): string {
	// study hall style periods can come through with no course name at all
	if (!name) return '';
	return name
		.toLowerCase()
		.replace(/\b([a-z])/g, (m) => m.toUpperCase())
		.replace(/\b(Ap|Apgt|Ii|Iii|Iv|Bc|Ab|Pe|Dc)\b/g, (m) => m.toUpperCase());
}

export type Semester = 'S1' | 'S2';

// S2 once any course has NW3 or NW4 graded, else S1
export function currentSemester(snap: Snapshot): Semester {
	return snap.courses.some((c) => c.periods.NW3 || c.periods.NW4) ? 'S2' : 'S1';
}

export const hasSemesterData = (snap: Snapshot, sem: Semester): boolean =>
	snap.courses.some((c) => (sem === 'S1' ? c.periods.NW1 || c.periods.NW2 : c.periods.NW3 || c.periods.NW4));

export const SEMESTER_COLUMNS: Record<Semester, { nw: [string, string]; exam: string; label: string }> = {
	S1: { nw: ['NW1', 'NW2'], exam: 'SE1', label: 'Sem 1' },
	S2: { nw: ['NW3', 'NW4'], exam: 'SE2', label: 'Sem 2' }
};

// from the grid's class label, 'Period 3 - Year' -> '3'
export const coursePeriod = (_snap: Snapshot, course: SnapshotCourse): string | null => periodOf(course.schedule);

// S2 starts with NW3 once a bucket read has dated it, january until then
export function semesterOn(snap: Snapshot, date: string): Semester {
	const s2 = termDates(snap.courses).get(SEMESTER_COLUMNS.S2.nw[0])?.start;
	if (s2) return date >= s2 ? 'S2' : 'S1';
	return Number(date.slice(5, 7)) >= 8 ? 'S1' : 'S2';
}

// the class in a period on a date; one period can hold an S1 class and a different S2 one, the label's semester picks
export function classIn(snap: Snapshot, period: string, date: string): SnapshotCourse | null {
	const p = period.replace(/^0+(?=\d)/, '').toUpperCase();
	const here = visibleCourses(snap).filter((c) => periodOf(c.schedule) === p);
	const sem = semesterOn(snap, date);
	return here.find((c) => labelSemester(c.schedule) === sem) ?? here.find((c) => labelSemester(c.schedule) == null) ?? null;
}

// skyward sometimes lists a class twice (rescheduled section), one full and one empty,
// so hide the empty copy when a same-named class has grades
export function visibleCourses(snap: Snapshot): SnapshotCourse[] {
	const hasGrades = (c: SnapshotCourse) =>
		Object.keys(c.periods).length > 0 || Object.values(c.grid).some((g) => g.percent != null);
	const key = (c: SnapshotCourse) => c.name.trim().toLowerCase();
	const graded = new Set(snap.courses.filter(hasGrades).map(key));
	return snap.courses.filter((c) => hasGrades(c) || !graded.has(key(c)));
}

// time until a timestamp, for the next sync line
export function untilLabel(iso: string, now = Date.now()): string {
	const m = Math.round((Date.parse(iso) - now) / 60_000);
	return m <= 0 ? 'any moment' : m === 1 ? 'in 1 min' : `in ${m} min`;
}

export function timeAgo(iso: string, now = Date.now()): string {
	const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
	if (s < 60) return 'just now';
	const m = Math.round(s / 60);
	if (m < 60) return `${m}m ago`;
	const h = Math.round(m / 60);
	if (h < 24) return `${h}h ago`;
	const d = Math.round(h / 24);
	return d < 7 ? `${d}d ago` : new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// digest sent to the ai overview: grades only, no name/photo/login
export function buildDigest(label: string, rows: Array<{ name: string; sem: number | null }>, lines: string[], overall: number | null = null): string {
	const graded = rows.filter((r): r is { name: string; sem: number } => r.sem != null);
	const grades = graded.map((r) => `${prettyCourse(r.name)}: ${r.sem.toFixed(1)}`);
	// picked here, not by the model: it gets the lowest wrong and skips bad news
	const lowest = graded.reduce<{ name: string; sem: number } | null>((min, r) => (!min || r.sem < min.sem ? r : min), null);
	const highest = graded.reduce<{ name: string; sem: number } | null>((max, r) => (!max || r.sem > max.sem ? r : max), null);
	const move = lines.find((l) => /Class grade [\d.]+% → /.test(l));
	const focus =
		move ??
		(lowest && overall != null && overall - lowest.sem >= 3
			? `Lowest grade: ${prettyCourse(lowest.name)} at ${lowest.sem.toFixed(1)}`
			: highest && graded.length > 1
				? `Highest grade: ${prettyCourse(highest.name)} at ${highest.sem.toFixed(1)}`
				: '');
	return [
		overall != null ? `Overall average: ${overall.toFixed(1)} (${letter(overall)})` : '',
		'',
		'Detail to mention:',
		focus || 'none',
		'',
		`${label} grades by course:`,
		...grades
	]
		.join('\n')
		.slice(0, 3500);
}
