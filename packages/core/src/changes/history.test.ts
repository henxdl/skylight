// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import type { ChangeSet } from './diff.js';
import { buildHistory } from './history.js';
import type { Snapshot, SnapshotAssignment } from '../snapshot/types.js';

const a = (id: string, dueDate: string | null, earned: number | null, possible: number | null, noCount = false): SnapshotAssignment => ({
	id,
	name: `Item ${id}`,
	category: 'Major',
	dueDate,
	earned,
	possible,
	noCount
});

const snap = (assignments: SnapshotAssignment[], attendance: Snapshot['attendance'] = null): Snapshot => ({
	version: 3,
	fetchedAt: '2026-10-01T12:00:00Z',
	districtId: 'plano',
	gridPeriods: ['NW1'],
	courses: [
		{
			id: 'c1',
			code: 'MATH',
			name: 'CALCULUS BC AP',
			teacher: 'T',
			schedule: '',
			missingAssignments: null,
			grid: {},
			periods: {
				NW1: { period: 'NW1', term: 'NW1', termStart: null, termEnd: null, skywardPercent: null, assignments, weights: null }
			}
		}
	],
	attendance,
	schedule: null,
	academicHistory: null
});

const stored = (...ids: string[]): ChangeSet => ({
	at: '2026-09-20T15:00:00Z',
	gpaBefore: null,
	gpaAfter: null,
	events: [
		{
			type: 'grade',
			courseId: 'c1',
			course: 'CALCULUS BC AP',
			period: 'NW1',
			before: 90,
			after: 91,
			finalBefore: 90,
			finalAfter: 91,
			letterBefore: 'A',
			letterAfter: 'A',
			items: ids.map((id) => ({ id, name: id, category: 'Major', dueDate: null, earned: 1, possible: 1, previous: null, kind: 'new' as const }))
		}
	]
});

describe('buildHistory', () => {
	it('groups graded items by due date, newest first, with no invented before/after', () => {
		const h = buildHistory(snap([a('1', '2026-09-01', 18, 20), a('2', '2026-09-01', 5, 5), a('3', '2026-09-10', 90, 100)]), []);
		expect(h.map((x) => x.date)).toEqual(['2026-09-10', '2026-09-01']);
		const e = h[1]!.events[0]!;
		expect(e).toMatchObject({ type: 'grade', before: null, after: null, finalAfter: null });
		expect(e.type === 'grade' && e.items.length).toBe(2);
	});

	it('skips ungraded, no-count and undated items', () => {
		const h = buildHistory(snap([a('1', '2026-09-01', null, 20), a('2', '2026-09-01', 5, 5, true), a('3', null, 9, 10)]), []);
		expect(h).toEqual([]);
	});

	it('drops an assignment already in a stored change set (matched on id)', () => {
		const h = buildHistory(snap([a('1', '2026-09-01', 18, 20), a('2', '2026-09-02', 5, 5)]), [stored('1')]);
		expect(h.map((x) => x.date)).toEqual(['2026-09-02']);
	});

	it('lists attendance days with marks and skips ones already stored', () => {
		const day = (id: string, date: string, marks: number) => ({
			id,
			date,
			weekday: 'Mon',
			marks: Array.from({ length: marks }, () => ({ period: '1', code: 'ADN', type: 'Absent', reason: null }))
		});
		const att = {
			days: [day('d1', '2026-09-08', 1), day('d2', '2026-09-09', 0), day('d3', '2026-09-15', 1)],
			totals: { daysAbsent: null, daysExcused: null, daysUnexcused: null, daysOther: null, tardies: null },
			legend: { types: {}, reasons: {} }
		};
		const h = buildHistory(snap([], att), [
			{ at: '2026-09-16T10:00:00Z', gpaBefore: null, gpaAfter: null, events: [{ type: 'attendance', days: [day('d3', '2026-09-15', 1)] }] }
		]);
		expect(h.map((x) => x.date)).toEqual(['2026-09-08']);
	});
});
