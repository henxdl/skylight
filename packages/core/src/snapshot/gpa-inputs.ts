// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import type { GpaCourse } from '../grades/gpa.js';
import { PLANO_PERIOD_RULES } from '../grades/periods.js';
import type { AcademicHistory } from '../skyward/parse/academic-history.js';
import { coursePeriodPercents } from './compute.js';
import type { Snapshot, SnapshotCourse } from './types.js';

// a year course is two half-credit semester entries, a one-semester course is one
const HALF = 0.5;

// "2026-2027" for any date from aug 2026 through jul 2027
export function schoolYearOf(isoDate: string): string {
	const y = Number(isoDate.slice(0, 4));
	const m = Number(isoDate.slice(5, 7));
	const start = m >= 8 ? y : y - 1;
	return `${start}-${start + 1}`;
}

// finished once its last nine-weeks ends, or its exam has a grade; asOf makes it reproducible
export function semesterFinished(
	course: SnapshotCourse,
	semester: 'S1' | 'S2',
	asOf: string
): boolean {
	const rule = PLANO_PERIOD_RULES.derived.find((d) => d.id === semester);
	const lastNW = rule?.average.at(-1);
	const ended = lastNW ? course.periods[lastNW]?.termEnd : null;
	if (ended && ended < asOf) return true;
	const exam = rule?.exam?.id;
	return !!exam && course.grid[exam]?.percent != null;
}

export function currentGpaCourses(
	s: Snapshot,
	asOf: string = s.fetchedAt.slice(0, 10)
): GpaCourse[] {
	return s.courses.flatMap((c) => {
		const p = coursePeriodPercents(c);
		return (['S1', 'S2'] as const)
			.filter((sem) => p[sem] != null)
			.map((sem) => ({
				name: c.name,
				percent: p[sem],
				credit: HALF,
				finished: semesterFinished(c, sem, asOf)
			}));
	});
}

// level 1 spanish or french, the ones middle school spreads over two years
const SPLIT_LANG = /^\s*(span(ish)?|fren(ch)?)\b\.?\s*(1|i)\s*[ab]?\b/i;

const splitLang = (name: string): string | null => SPLIT_LANG.exec(name)?.[1]?.slice(0, 2).toLowerCase() ?? null;

// one credit spread over two years, so each year's semesters average into a single semester
function splitYears(history: AcademicHistory): Set<string> {
	const years = new Map<string, Set<string>>();
	for (const term of history.terms)
		for (const c of term.courses) {
			const k = splitLang(c.name);
			if (k) (years.get(k) ?? years.set(k, new Set()).get(k)!).add(term.schoolYear);
		}
	return new Set([...years].filter(([, ys]) => ys.size > 1).map(([k]) => k));
}

// earlier years' grades; a final-only term counts as a full credit
export function priorGpaCourses(history: AcademicHistory, currentYear: string | null): GpaCourse[] {
	const out: GpaCourse[] = [];
	const split = splitYears(history);
	for (const term of history.terms) {
		// current school year also shows up in history once grades post, don't double count
		if (currentYear && term.schoolYear === currentYear) continue;
		// skyward can list a split course twice in a year, each row with one semester filled
		const merged = new Map<string, { name: string; sems: number[] }>();
		for (const c of term.courses) {
			const { S1, S2, FIN } = c.grades;
			const base = { name: c.name, school: term.school, schoolYear: term.schoolYear };
			const k = splitLang(c.name);
			if (k && split.has(k)) {
				const m = merged.get(k) ?? merged.set(k, { name: c.name, sems: [] }).get(k)!;
				for (const v of [S1, S2]) if (v != null) m.sems.push(v);
				if (S1 == null && S2 == null && FIN != null) m.sems.push(FIN);
				continue;
			}
			if (S1 != null || S2 != null) {
				if (S1 != null) out.push({ ...base, percent: S1, credit: HALF });
				if (S2 != null) out.push({ ...base, percent: S2, credit: HALF });
			} else if (FIN != null) {
				out.push({ ...base, percent: FIN, credit: 1 });
			}
		}
		for (const { name, sems } of merged.values())
			if (sems.length)
				out.push({ name, school: term.school, schoolYear: term.schoolYear, percent: sems.reduce((a, b) => a + b, 0) / sems.length, credit: HALF });
	}
	return out;
}

// only schools that say high count, so a campus without "middle" in its name is not a year
const IS_HIGH = /\b(high|senior|hs|sr)\b/i;
const NOT_HIGH = /\b(middle|elementary|intermediate|junior|primary|ms|jh)\b/i;

export function gradeLevel(history: AcademicHistory | null | undefined, currentYear: string): number | null {
	if (!history) return null;
	const past = history.terms.filter((t) => t.schoolYear < currentYear);
	// a middle schooler's summer or hs credit class at a high school campus doesn't make that year high school
	const middle = new Set(past.filter((t) => NOT_HIGH.test(t.school)).map((t) => t.schoolYear));
	const years = new Set(past.filter((t) => IS_HIGH.test(t.school) && !NOT_HIGH.test(t.school) && !middle.has(t.schoolYear)).map((t) => t.schoolYear));
	return Math.min(9 + years.size, 12);
}

// history lists this year only once grades post, so last year's high school stands in
export function currentSchool(history: AcademicHistory | null | undefined, currentYear: string, level?: number | null): string | null {
	const terms = history?.terms ?? [];
	const now = terms.find((t) => t.schoolYear === currentYear);
	if (now) return now.school;
	const last = terms.filter((t) => t.schoolYear < currentYear).sort((a, b) => (a.schoolYear < b.schoolYear ? 1 : -1))[0];
	if (!last) return null;
	// a first year at a new campus (6th, 9th) can't be told from the old one
	const high = IS_HIGH.test(last.school) && !NOT_HIGH.test(last.school);
	const elementary = /\b(elementary|primary)\b/i.test(last.school);
	if (level === 9 && !high) return null;
	if (level === 6 && elementary) return null;
	return last.school;
}

// without a grade level only this year's campus counts, last year's can't tell a new 9th grader apart
export function inMiddleSchool(history: AcademicHistory | null | undefined, currentYear: string, level?: number | null): boolean {
	if (level != null) return level < 9;
	return (history?.terms ?? []).some((t) => t.schoolYear === currentYear && NOT_HIGH.test(t.school));
}

// graduating class, 10th grade in 2026-27 is 2029
// skyward's own grade level wins, counting history years is the fallback
export function classYearOf(history: AcademicHistory | null | undefined, currentYear: string, known?: number | null): number | null {
	const level = known ?? gradeLevel(history, currentYear);
	return level == null ? null : Number(currentYear.slice(5)) + 12 - level;
}
