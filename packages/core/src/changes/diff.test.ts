// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import type { SkywardMessage } from '../skyward/parse/messages.js';
import type { Snapshot, SnapshotAssignment, SnapshotCourse } from '../snapshot/types.js';
import { diffSnapshots } from './diff.js';

const WEIGHTS = [{ category: 'Major', weight: 100 }];
const a = (
	id: string,
	earned: number | null,
	possible: number | null = 100
): SnapshotAssignment => ({
	id,
	name: `Task ${id}`,
	category: 'Major',
	dueDate: '2026-09-01',
	earned,
	possible
});

function course(
	id: string,
	assignments: SnapshotAssignment[],
	extra: Partial<SnapshotCourse> = {}
): SnapshotCourse {
	return {
		id,
		code: id,
		name: `COURSE ${id}`,
		teacher: 'T',
		schedule: '',
		missingAssignments: 0,
		grid: {},
		periods: {
			NW1: {
				period: 'NW1',
				term: 'NW1',
				termStart: null,
				termEnd: null,
				skywardPercent: null,
				assignments,
				weights: WEIGHTS
			}
		},
		...extra
	};
}

const snap = (courses: SnapshotCourse[], extra: Partial<Snapshot> = {}): Snapshot => ({
	version: 3, fetchedAt: '2026-09-18T12:00:00.000Z', districtId: 'x', gridPeriods: ['NW1'], courses,
	attendance: null, academicHistory: null, ...extra
});

const msg = (id: string, extra: Partial<SkywardMessage> = {}): SkywardMessage => ({
	id, from: 'Ms. Lane', subject: `Subject ${id}`, preview: 'secret preview text', at: '2026-09-18T08:00:00',
	read: false, highPriority: false, hasAttachments: false, ...extra
});

describe('diffSnapshots', () => {
	it('reports a posted semester exam, which has no assignments, with the semester grade it moved', () => {
		const prev = snap([course('1', [a('a', 90)], { grid: { S1: { raw: '90', percent: 90 } } })]);
		const next = snap([course('1', [a('a', 90)], { grid: { SE1: { raw: '84', percent: 84 }, S1: { raw: '88', percent: 88 } } })]);
		expect(diffSnapshots(prev, next)?.events).toEqual([
			{ type: 'exam', courseId: '1', course: 'COURSE 1', period: 'SE1', before: null, after: 84, semBefore: 90, semAfter: 88 }
		]);
		expect(diffSnapshots(next, structuredClone(next))).toBeNull();
	});

	it('reports a re-scored exam but not one that went blank', () => {
		const at = (p: number | null) => snap([course('1', [], { grid: { SE2: { raw: String(p ?? ''), percent: p } } })]);
		expect(diffSnapshots(at(80), at(85))?.events[0]).toMatchObject({ type: 'exam', period: 'SE2', before: 80, after: 85 });
		expect(diffSnapshots(at(80), at(null))).toBeNull();
	});

	it('stays quiet when the first exact read only sharpens an unchanged exam, but reports a later re-score', () => {
		const at = (percent: number, readAt?: string) =>
			snap([course('1', [], { grid: { SE1: { raw: '96', percent, ...(readAt ? { readAt } : {}) } } })]);
		expect(diffSnapshots(at(96), at(96.3, '2026-12-20T00:00:00.000Z'))).toBeNull();
		expect(diffSnapshots(at(96.3, '2026-12-20T00:00:00.000Z'), at(95.8, '2026-12-21T00:00:00.000Z'))?.events[0]).toMatchObject({
			type: 'exam',
			before: 96.3,
			after: 95.8
		});
	});

	it('is null when nothing changed', () => {
		const s = snap([course('1', [a('a', 90)])]);
		expect(diffSnapshots(s, structuredClone(s))).toBeNull();
	});

	it('reports a new grade with its effect on the period, final, and letter', () => {
		const prev = snap([course('1', [a('a', 95)])]);
		const next = snap([course('1', [a('a', 95), a('b', 70)])]);
		const set = diffSnapshots(prev, next)!;
		const ev = set.events[0]!;
		expect(ev).toMatchObject({
			type: 'grade',
			period: 'NW1',
			before: 95,
			after: 82.5,
			letterBefore: 'A',
			letterAfter: 'B'
		});
		if (ev.type !== 'grade') throw new Error('unreachable');
		expect(ev.items).toEqual([
			expect.objectContaining({
				name: 'Task b',
				earned: 70,
				possible: 100,
				kind: 'new',
				previous: null
			})
		]);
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

	it('treats an ungraded assignment that gets a score as new, and a re-score as updated', () => {
		const prev = snap([course('1', [a('a', 80), a('b', null, 100)])]);
		const next = snap([course('1', [a('a', 90), a('b', 100, 100)])]);
		const ev = diffSnapshots(prev, next)!.events[0]!;
		if (ev.type !== 'grade') throw new Error('unreachable');
		expect(ev.items.map((i) => [i.name, i.kind, i.previous])).toEqual([
			['Task a', 'updated', { earned: 80, possible: 100 }],
			['Task b', 'new', null]
		]);
		expect(ev.before).toBe(80);
		expect(ev.after).toBe(95);
	});

	it('handles a whole new period appearing (no earlier period grade)', () => {
		const prev = snap([course('1', [a('a', 90)])]);
		const c = course('1', [a('a', 90)]);
		c.periods.NW2 = {
			period: 'NW2',
			term: 'NW2',
			termStart: null,
			termEnd: null,
			skywardPercent: null,
			assignments: [a('z', 70)],
			weights: WEIGHTS
		};
		const ev = diffSnapshots(prev, snap([c]))!.events[0]!;
		if (ev.type !== 'grade') throw new Error('unreachable');
		expect(ev).toMatchObject({
			period: 'NW2',
			before: null,
			after: 70,
			finalBefore: 90,
			finalAfter: 80
		});
	});

	it('flags more missing assignments and new attendance days', () => {
		const att = (ids: string[]) => ({
			days: ids.map((id) => ({ id, date: '2026-09-17', weekday: 'Thursday', marks: [] })),
			totals: { daysAbsent: 0, daysExcused: 0, daysUnexcused: 0, daysOther: 0, tardies: 0 },
			legend: { types: {}, reasons: {} }
		});
		const prev = snap([course('1', [a('a', 90)], { missingAssignments: 0 })], { attendance: att(['1']) });
		const next = snap([course('1', [a('a', 90)], { missingAssignments: 2 })], { attendance: att(['1', '2']) });
		const types = diffSnapshots(prev, next)!.events.map((e) => e.type);
		expect(types).toEqual(['missing', 'attendance']);
	});

	it('ignores the schedule an older saved snapshot still carries', () => {
		const old = { ...snap([course('1', [a('a', 90)])]), schedule: { days: ['M'], periods: ['1'], entries: [] } } as Snapshot;
		expect(diffSnapshots(old, snap([course('1', [a('a', 90)])]))).toBeNull();
	});

	it('catches a teacher correcting an old assignment weeks later', () => {
		const old = a('a', 70);
		const prev = snap([course('1', [old, a('b', 90)])], { fetchedAt: '2026-08-20T12:00:00.000Z' });
		const next = snap([course('1', [{ ...old, earned: 85 }, a('b', 90)])]);
		const ev = diffSnapshots(prev, next)!.events[0]!;
		if (ev.type !== 'grade') throw new Error('unreachable');
		expect(ev.items).toEqual([
			expect.objectContaining({
				name: 'Task a',
				kind: 'updated',
				earned: 85,
				previous: { earned: 70, possible: 100 }
			})
		]);
	});

	it('reports a graded assignment that was removed or lost its score, with the last score', () => {
		const prev = snap([course('1', [a('a', 90), a('b', 60), a('c', 70)])]);
		const next = snap([course('1', [a('a', 90), a('c', null, 100)])]);
		const ev = diffSnapshots(prev, next)!.events[0]!;
		if (ev.type !== 'grade') throw new Error('unreachable');
		expect(ev.items.map((i) => [i.name, i.kind, i.earned])).toEqual([
			['Task b', 'removed', 60],
			['Task c', 'ungraded', 70]
		]);
		expect(ev.before).toBeCloseTo(73.33);
		expect(ev.after).toBe(90);
	});

	it('stays quiet when a parser bump turns a dropped score no count, not when the teacher does', () => {
		const rev = (items: SnapshotAssignment[], parseRev: number) => {
			const c = course('1', items);
			c.periods.NW1!.parseRev = parseRev;
			return snap([c]);
		};
		const was = [a('a', 90), a('b', 60)];
		const now = [a('a', 90), { ...a('b', 60), noCount: true }];
		expect(diffSnapshots(rev(was, 5), rev(now, 6))).toBeNull();
		expect(diffSnapshots(rev(was, 6), rev(now, 6))!.events).toHaveLength(1);
	});

	it("uses skyward's percent when it disagrees with the scores", () => {
		const c = course('1', [a('a', 90), a('b', 70)]);
		c.periods.NW1!.skywardPercent = 90;
		expect(diffSnapshots(snap([course('1', [a('a', 90)])]), snap([c]))!.events[0]).toMatchObject({ before: 90, after: 90 });
	});

	it('reports no removals from an incomplete read or an emptied period', () => {
		const prev = snap([course('1', [a('a', 90), a('b', 60)])]);
		expect(diffSnapshots(prev, snap([course('1', [a('a', 90)])], { incomplete: true }))).toBeNull();
		expect(diffSnapshots(prev, snap([course('1', [])]))).toBeNull();
	});

	it('never diffs against an incomplete baseline', () => {
		const prev = snap([course('1', [a('a', 90)])], { incomplete: true });
		const next = snap([course('1', [a('a', 90), a('b', 70)])]);
		expect(diffSnapshots(prev, next)).toBeNull();
	});

	it('does not report a course that was not in the earlier snapshot', () => {
		const prev = snap([course('1', [a('a', 90)])]);
		const next = snap([course('1', [a('a', 90)]), course('2', [a('q', 50)])]);
		expect(diffSnapshots(prev, next)).toBeNull();
	});

	it('never reports a "No Count" assignment getting a score as a grade change', () => {
		const prev = snap([course('1', [a('a', 90), { ...a('b', null), noCount: true }])]);
		const next = snap([course('1', [a('a', 90), { ...a('b', 0), noCount: true }])]);
		expect(diffSnapshots(prev, next)).toBeNull();
	});

	it('reports only unread inbox messages it has not seen before, without the preview', () => {
		const prev = snap([course('1', [a('a', 90)])], { messages: [msg('1'), msg('2')] });
		const next = snap([course('1', [a('a', 90)])], { messages: [msg('4'), msg('3', { read: true }), msg('1'), msg('2')] });
		const ev = diffSnapshots(prev, next)!.events[0]!;
		expect(ev).toEqual({
			type: 'message',
			messages: [{ id: '4', from: 'Ms. Lane', subject: 'Subject 4', at: '2026-09-18T08:00:00', highPriority: false }]
		});
		expect(JSON.stringify(ev)).not.toContain('secret preview');
	});

	it('announces nothing on the first inbox read', () => {
		const prev = snap([course('1', [a('a', 90)])]);
		const next = snap([course('1', [a('a', 90)])], { messages: [msg('1'), msg('2')] });
		expect(diffSnapshots(prev, next)).toBeNull();
	});

	it('caps new messages at ten', () => {
		const prev = snap([course('1', [a('a', 90)])], { messages: [] });
		const next = snap([course('1', [a('a', 90)])], { messages: Array.from({ length: 14 }, (_, i) => msg(String(i))) });
		const ev = diffSnapshots(prev, next)!.events[0]!;
		if (ev.type !== 'message') throw new Error('unreachable');
		expect(ev.messages.map((m) => m.id)).toEqual(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
	});

	it('does not fold a "No Count" re-score into another course change happening at the same time', () => {
		const prev = snap([course('1', [a('a', 90), { ...a('b', null), noCount: true }])]);
		const next = snap([course('1', [a('a', 90), { ...a('b', 0), noCount: true }, a('c', 70)])]);
		const ev = diffSnapshots(prev, next)!.events[0]!;
		if (ev.type !== 'grade') throw new Error('unreachable');
		expect(ev.items.map((i) => i.name)).toEqual(['Task c']);
	});
});
