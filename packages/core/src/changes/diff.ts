import { computeTermGrade } from '../grades/calc.js';
import { coursePeriodPercents as periodPercents } from '../snapshot/compute.js';
import { computeGpaReport } from '../grades/gpa.js';
import { currentGpaCourses, priorGpaCourses, schoolYearOf } from '../snapshot/gpa-inputs.js';
import { letterGrade } from '../grades/letter.js';
type AttendanceDay = { id: string; date: string; weekday: string; marks: { period: string; code: string }[] };
import type { Snapshot, SnapshotAssignment } from '../snapshot/types.js';

export interface ItemChange {
	name: string;
	category: string;
	dueDate: string | null;
	earned: number;
	possible: number;
	previous: { earned: number; possible: number } | null;
	kind: 'new' | 'updated';
}

export type ChangeEvent =
	| {
			type: 'grade';
			courseId: string;
			course: string;
			period: string;
			items: ItemChange[];
			before: number | null;
			after: number | null;
			finalBefore: number | null;
			finalAfter: number | null;
			letterBefore: string;
			letterAfter: string;
	  }
	| { type: 'attendance'; days: AttendanceDay[] }
	| { type: 'missing'; courseId: string; course: string; before: number; after: number }
	| { type: 'schedule'; added: string[]; removed: string[] };

export interface ChangeSet {
	at: string;
	events: ChangeEvent[];
	gpaBefore: number | null;
	gpaAfter: number | null;
}

const isGraded = (a: SnapshotAssignment): a is SnapshotAssignment & { earned: number; possible: number } =>
	a.earned != null && a.possible != null;

function gpaOf(s: Snapshot): number | null {
	const asOf = s.fetchedAt.slice(0, 10);
	const prior = s.academicHistory ? priorGpaCourses(s.academicHistory, schoolYearOf(asOf)) : [];
	return computeGpaReport(currentGpaCourses(s, asOf), prior).cumulative.withCurrent;
}


export function diffSnapshots(prev: Snapshot, next: Snapshot): ChangeSet | null {
	const events: ChangeEvent[] = [];
	const prevCourses = new Map(prev.courses.map((c) => [c.id, c]));

	for (const course of next.courses) {
		const old = prevCourses.get(course.id) ?? { ...course, periods: {}, missingAssignments: 0 };

		const oldFinal = periodPercents(old);
		const newFinal = periodPercents(course);

		for (const [period, np] of Object.entries(course.periods)) {
			const op = old.periods[period];
			const oldById = new Map((op?.assignments ?? []).map((a) => [a.id, a]));
			const items: ItemChange[] = [];
			for (const a of np.assignments) {
				if (!isGraded(a)) continue;
				const was = oldById.get(a.id);
				const wasGraded = was && isGraded(was) ? was : null;
				if (!wasGraded) {
					items.push({ name: a.name, category: a.category, dueDate: a.dueDate, earned: a.earned, possible: a.possible, previous: null, kind: 'new' });
				}
			}
			if (!items.length) continue;

			const before = op ? computeTermGrade(op.assignments, op.weights).percent : null;
			const after = computeTermGrade(np.assignments, np.weights).percent;
			const finalBefore = oldFinal.FIN ?? null;
			const finalAfter = newFinal.FIN ?? null;
			events.push({
				type: 'grade',
				courseId: course.id,
				course: course.name,
				period,
				items,
				before,
				after,
				finalBefore,
				finalAfter,
				letterBefore: letterGrade(finalBefore),
				letterAfter: letterGrade(finalAfter)
			});
		}

	}



	if (!events.length) return null;
	return { at: next.fetchedAt, events, gpaBefore: gpaOf(prev), gpaAfter: gpaOf(next) };
}
