// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { coursePeriodPercents as periodPercents, periodPercent } from '../snapshot/compute.js';
import { computeGpaReport } from '../grades/gpa.js';
import { gpaConfigFor } from '../grades/gpa.config.js';
import { classYearOf, currentGpaCourses, priorGpaCourses, schoolYearOf } from '../snapshot/gpa-inputs.js';
import { letterGrade } from '../grades/letter.js';
import type { AttendanceDay } from '../skyward/parse/attendance.js';
import type { Snapshot, SnapshotAssignment } from '../snapshot/types.js';

export interface ItemChange {
	id: string;
	name: string;
	category: string;
	dueDate: string | null;
	earned: number;
	possible: number;
	previous: { earned: number; possible: number } | null;
	// removed and ungraded carry the last score in earned/possible
	kind: 'new' | 'updated' | 'removed' | 'ungraded';
}

export interface MessageChange {
	id: string;
	from: string;
	subject: string;
	at: string | null;
	highPriority: boolean;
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
	| {
			type: 'exam';
			courseId: string;
			course: string;
			period: string; // SE1 or SE2
			before: number | null;
			after: number;
			semBefore: number | null;
			semAfter: number | null;
	  }
	| { type: 'attendance'; days: AttendanceDay[] }
	| { type: 'missing'; courseId: string; course: string; before: number; after: number }
	| { type: 'message'; messages: MessageChange[] }
	// no longer generated since the schedule screen was dropped, kept so stored history still renders
	| { type: 'schedule'; added: string[]; removed: string[] };

export interface ChangeSet {
	at: string;
	events: ChangeEvent[];
	gpaBefore: number | null;
	gpaAfter: number | null;
}

const MAX_NEW_MESSAGES = 10;
const EXAM = /^SE(\d)$/;

// "no count" items don't affect the grade, so scoring one isn't a grade event
const isGraded = (a: SnapshotAssignment): a is SnapshotAssignment & { earned: number; possible: number } =>
	a.earned != null && a.possible != null && !a.noCount;

function gpaOf(s: Snapshot): number | null {
	const asOf = s.fetchedAt.slice(0, 10);
	const year = schoolYearOf(asOf);
	const prior = s.academicHistory ? priorGpaCourses(s.academicHistory, year) : [];
	const cfg = gpaConfigFor(classYearOf(s.academicHistory, year, s.gradeLevel), s.gradeLevel);
	return computeGpaReport(currentGpaCourses(s, asOf), prior, cfg).cumulative.withCurrent;
}

export function diffSnapshots(prev: Snapshot, next: Snapshot): ChangeSet | null {
	// partial baseline means missing grades, so everything read later would look "new"
	if (prev.incomplete) return null;
	const events: ChangeEvent[] = [];
	const prevCourses = new Map(prev.courses.map((c) => [c.id, c]));

	for (const course of next.courses) {
		const old = prevCourses.get(course.id);
		if (!old) continue;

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
					items.push({
						id: a.id,
						name: a.name,
						category: a.category,
						dueDate: a.dueDate,
						earned: a.earned,
						possible: a.possible,
						previous: null,
						kind: 'new'
					});
				} else if (wasGraded.earned !== a.earned || wasGraded.possible !== a.possible) {
					items.push({
						id: a.id,
						name: a.name,
						category: a.category,
						dueDate: a.dueDate,
						earned: a.earned,
						possible: a.possible,
						previous: { earned: wasGraded.earned, possible: wasGraded.possible },
						kind: 'updated'
					});
				}
			}
			// a cut-short run can miss rows, and an emptied period is more likely a bad read
			if (op && !next.incomplete && np.assignments.length) {
				const nowById = new Map(np.assignments.map((a) => [a.id, a]));
				for (const was of op.assignments) {
					if (!isGraded(was)) continue;
					const now = nowById.get(was.id);
					if (now && isGraded(now)) continue;
					// a parser bump can turn a score no count without the teacher touching it
					if (now?.noCount && op.parseRev !== np.parseRev) continue;
					items.push({
						id: was.id,
						name: was.name,
						category: was.category,
						dueDate: was.dueDate,
						earned: was.earned,
						possible: was.possible,
						previous: null,
						kind: now ? 'ungraded' : 'removed'
					});
				}
			}
			if (!items.length) continue;

			const before = op ? periodPercent(op) : null;
			const after = periodPercent(np);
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

		// exams have no assignments to diff, only the grid cell skyward posts
		for (const [period, cell] of Object.entries(course.grid)) {
			const n = EXAM.exec(period)?.[1];
			const after = cell.percent;
			const prior = old.grid[period];
			const before = prior?.percent ?? null;
			if (!n || after == null || after === before) continue;
			if (prior && !prior.readAt && prior.raw === cell.raw) continue;
			const sem = `S${n}`;
			events.push({
				type: 'exam',
				courseId: course.id,
				course: course.name,
				period,
				before,
				after,
				semBefore: old.grid[sem]?.percent ?? null,
				semAfter: course.grid[sem]?.percent ?? null
			});
		}

		if ((course.missingAssignments ?? 0) > (old.missingAssignments ?? 0)) {
			events.push({ type: 'missing', courseId: course.id, course: course.name, before: old.missingAssignments ?? 0, after: course.missingAssignments ?? 0 });
		}
	}

	if (prev.attendance && next.attendance) {
		const seen = new Set(prev.attendance.days.map((d) => d.id));
		const days = next.attendance.days.filter((d) => !seen.has(d.id));
		if (days.length) events.push({ type: 'attendance', days });
	}

	// no earlier inbox read means a first fetch, which would announce the whole inbox
	if (prev.messages && next.messages) {
		const seen = new Set(prev.messages.map((m) => m.id));
		const messages = next.messages
			.filter((m) => !seen.has(m.id) && !m.read)
			.slice(0, MAX_NEW_MESSAGES)
			.map(({ id, from, subject, at, highPriority }): MessageChange => ({ id, from, subject, at, highPriority }));
		if (messages.length) events.push({ type: 'message', messages });
	}

	if (!events.length) return null;
	return { at: next.fetchedAt, events, gpaBefore: gpaOf(prev), gpaAfter: gpaOf(next) };
}
