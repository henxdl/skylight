// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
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

// earlier years' grades; a final-only term counts as a full credit
export function priorGpaCourses(history: AcademicHistory, currentYear: string | null): GpaCourse[] {
	const out: GpaCourse[] = [];
	for (const term of history.terms) {
		// current school year also shows up in history once grades post, don't double count
		if (currentYear && term.schoolYear === currentYear) continue;
		for (const c of term.courses) {
			const { S1, S2, FIN } = c.grades;
			const base = { name: c.name, school: term.school, schoolYear: term.schoolYear };
			if (S1 != null || S2 != null) {
				if (S1 != null) out.push({ ...base, percent: S1, credit: HALF });
				if (S2 != null) out.push({ ...base, percent: S2, credit: HALF });
			} else if (FIN != null) {
				out.push({ ...base, percent: FIN, credit: 1 });
			}
		}
	}
	return out;
}
