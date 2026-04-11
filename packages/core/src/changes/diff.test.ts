import { describe, expect, it } from 'vitest';
import type { Snapshot, SnapshotAssignment, SnapshotCourse } from '../snapshot/types.js';
import { diffSnapshots } from './diff.js';

const WEIGHTS = [{ category: 'Major', weight: 100 }];
const a = (id: string, earned: number | null, possible: number | null = 100): SnapshotAssignment => ({
	id, name: `Task ${id}`, category: 'Major', dueDate: '2026-09-01', earned, possible
});

function course(id: string, assignments: SnapshotAssignment[], extra: Partial<SnapshotCourse> = {}): SnapshotCourse {
	return {
		id, code: id, name: `COURSE ${id}`, teacher: 'T', schedule: '', missingAssignments: 0, grid: {},
		periods: { NW1: { period: 'NW1', term: 'NW1', termStart: null, termEnd: null, skywardPercent: null, assignments, weights: WEIGHTS } },
		...extra
	};
}

const snap = (courses: SnapshotCourse[], extra: Partial<Snapshot> = {}): Snapshot => ({
	version: 3, fetchedAt: '2026-09-18T12:00:00.000Z', districtId: 'x', gridPeriods: ['NW1'], courses,
	attendance: null, schedule: null, academicHistory: null, ...extra
});

describe('diffSnapshots', () => {
	it('is null when nothing changed', () => {
		const s = snap([course('1', [a('a', 90)])]);
		expect(diffSnapshots(s, structuredClone(s))).toBeNull();
	});

	it('reports a new grade with its effect on the period, final, and letter', () => {
		const prev = snap([course('1', [a('a', 95)])]);
		const next = snap([course('1', [a('a', 95), a('b', 70)])]);
		const set = diffSnapshots(prev, next)!;
		const ev = set.events[0]!;
		expect(ev).toMatchObject({ type: 'grade', period: 'NW1', before: 95, after: 82.5, letterBefore: 'A', letterAfter: 'B' });
		if (ev.type !== 'grade') throw new Error('unreachable');
		expect(ev.items).toEqual([expect.objectContaining({ name: 'Task b', earned: 70, possible: 100, kind: 'new', previous: null })]);
		expect(ev.finalBefore).toBe(95);
		expect(ev.finalAfter).toBe(82.5);
		expect(set.gpaBefore).toBeCloseTo(3.8);
		expect(set.gpaAfter).toBeCloseTo(3.2);
	});

	it('ignores assignments that are still ungraded', () => {
		const prev = snap([course('1', [a('a', 95)])]);
		const next = snap([course('1', [a('a', 95), a('b', null, null)])]);
		expect(diffSnapshots(prev, next)).toBeNull();
	});


	it('handles a whole new period appearing (no earlier period grade)', () => {
		const prev = snap([course('1', [a('a', 90)])]);
		const c = course('1', [a('a', 90)]);
		c.periods.NW2 = { period: 'NW2', term: 'NW2', termStart: null, termEnd: null, skywardPercent: null, assignments: [a('z', 70)], weights: WEIGHTS };
		const ev = diffSnapshots(prev, snap([c]))!.events[0]!;
		if (ev.type !== 'grade') throw new Error('unreachable');
		expect(ev).toMatchObject({ period: 'NW2', before: null, after: 70, finalBefore: 90, finalAfter: 80 });
	});




	it('does not report a course that was not in the earlier snapshot', () => {
		const prev = snap([course('1', [a('a', 90)])]);
		const next = snap([course('1', [a('a', 90)]), course('2', [a('q', 50)])]);
		expect(diffSnapshots(prev, next)).toBeNull();
	});


});
