// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { briefEvent, describeEvent, summarize } from './describe.js';
import type { ChangeEvent, ChangeSet, ItemChange } from './diff.js';

const item = (over: Partial<ItemChange> = {}): ItemChange => ({
	id: 'a1',
	name: 'Unit 2 Exam',
	category: 'Major',
	dueDate: null,
	earned: 100,
	possible: 100,
	previous: null,
	kind: 'new',
	...over
});

const grade = (over: Partial<Extract<ChangeEvent, { type: 'grade' }>> = {}): ChangeEvent => ({
	type: 'grade', courseId: '1', course: 'CALCULUS BC AP', period: 'NW1',
	items: [item()],
	before: 90.34, after: 91.47, finalBefore: 90.34, finalAfter: 91.47, letterBefore: 'A', letterAfter: 'A', ...over
});

const missing: ChangeEvent = { type: 'missing', courseId: '2', course: 'ART', before: 0, after: 1 };
const message = (...pairs: [string, string][]): ChangeEvent => ({
	type: 'message',
	messages: pairs.map(([from, subject], i) => ({ id: String(i), from, subject, at: null, highPriority: false }))
});
const one = message(['Ms. Lane', 'Field trip forms']);
const several = message(['Ms. Lane', 'Field trip forms'], ['Mr. Ortiz', 'Lab safety'], ['Ms. Lane', 'Reminder'], ['Counselor', 'Schedules']);
const set = (events: ChangeEvent[]): ChangeSet => ({ at: '2026-09-17T15:00:00Z', events, gpaBefore: null, gpaAfter: null });

describe('briefEvent', () => {
	it('splits a grade into the course, what happened, and the class grade as numbers', () => {
		const b = briefEvent(grade());
		expect(b).toMatchObject({ title: 'Calculus BC AP', line: '100 on Unit 2 Exam', kind: 'grade' });
		expect(b.before).toBeCloseTo(90.34);
		expect(b.after).toBeCloseTo(91.47);
		expect(b.delta).toBeCloseTo(1.13);
		expect(b.line).not.toMatch(/Ovr|9[01]\.|→ 9/);
	});

	it('shows points out of when the test is not out of 100', () => {
		expect(briefEvent(grade({ items: [item({ name: 'Quiz', category: 'Minor', earned: 9, possible: 10 })] })).line).toBe('9/10 on Quiz');
	});

	it('describes a re-score, several new grades, and several re-scores', () => {
		const rescored = item({ name: 'HW', earned: 100, previous: { earned: 80, possible: 100 }, kind: 'updated' });
		expect(briefEvent(grade({ items: [rescored] })).line).toBe('HW re-scored 80 → 100');
		expect(briefEvent(grade({ items: [rescored, { ...rescored, name: 'B' }, { ...rescored, name: 'C' }] })).line).toBe('3 grades updated');
		const fresh = item();
		expect(briefEvent(grade({ items: [fresh, { ...fresh, name: 'B' }, { ...fresh, name: 'C' }] })).line).toBe('3 new grades');
	});

	it('counts a mixed batch as grade changes and words removals plainly', () => {
		const fresh = item();
		const rescored = item({ name: 'HW', previous: { earned: 80, possible: 100 }, kind: 'updated' });
		expect(briefEvent(grade({ items: [fresh, rescored] })).line).toBe('2 grade changes');
		expect(briefEvent(grade({ items: [item({ kind: 'removed' })] })).line).toBe('Unit 2 Exam removed');
		expect(briefEvent(grade({ items: [item({ kind: 'ungraded' })] })).line).toBe('Unit 2 Exam no longer graded');
		expect(briefEvent(grade({ items: [item({ kind: 'removed' }), item({ name: 'B', kind: 'removed' })] })).line).toBe('2 grades removed');
	});

	it('leaves `before` null when the class had no grade yet, and still reports where it landed', () => {
		const b = briefEvent(grade({ finalBefore: null }));
		expect(b.before).toBeNull();
		expect(b.after).toBeCloseTo(91.47);
		expect(b.delta).toBeNull();
		expect(b.line).toBe('100 on Unit 2 Exam');
	});

	it('falls back to the grading period when the course has no final average', () => {
		const b = briefEvent(grade({ finalBefore: null, finalAfter: null }));
		expect(b.before).toBeCloseTo(90.34);
		expect(b.after).toBeCloseTo(91.47);
		expect(b.delta).toBeCloseTo(1.13);
	});

	it('words attendance, missing work and schedule changes plainly, with no grade figures', () => {
		const attendance = briefEvent({
			type: 'attendance',
			days: [{ id: '1', date: '2026-09-17', weekday: 'Thursday', marks: [{ period: '4', code: 'OC', type: 'OC', reason: null }] }]
		});
		expect(attendance).toMatchObject({ title: 'Attendance', line: 'Period 4: OC', before: null, after: null, delta: null });

		expect(briefEvent(missing)).toMatchObject({ title: 'Art', line: '1 missing assignment, was 0', delta: null });
		expect(briefEvent({ type: 'missing', courseId: '2', course: 'ART', before: 1, after: 3 }).line).toBe('3 missing assignments, was 1');

		expect(briefEvent({ type: 'schedule', added: ['Period 8: X'], removed: ['Period 3: Y'] })).toMatchObject({
			title: 'Schedule',
			line: 'Added Period 8: X, Dropped Period 3: Y'
		});
	});

	it('gives one message its subject and several their distinct senders', () => {
		expect(briefEvent(one)).toEqual({
			title: 'Message from Ms. Lane',
			line: 'Field trip forms',
			before: null,
			after: null,
			delta: null,
			kind: 'message'
		});
		expect(briefEvent(several)).toMatchObject({ title: '4 new messages', line: 'Ms. Lane, Mr. Ortiz, Counselor' });
	});
});

describe('describeEvent', () => {
	it('words a semester exam with the semester grade it moved', () => {
		const e: ChangeEvent = { type: 'exam', courseId: '1', course: 'CHEMISTRY H', period: 'SE1', before: null, after: 84, semBefore: 90, semAfter: 88.5 };
		expect(describeEvent(e)).toEqual({ title: 'Chemistry H', body: '84 on Semester 1 exam · Semester grade 90.0% → 88.5%' });
		expect(briefEvent(e)).toMatchObject({ line: '84 on Semester 1 exam', before: 90, after: 88.5, kind: 'exam' });
	});

	it('names the class and its own grade, with no "Ovr" and no raw term code', () => {
		const d = describeEvent(grade());
		expect(d.title).toBe('Calculus BC AP');
		expect(d.body).toBe('100 on Unit 2 Exam · Class grade 90.3% → 91.5% (+1.13)');
		expect(d.body).not.toContain('Ovr');
		expect(d.body).not.toContain('NW1');
	});

	it('leaves the letter grade out even when it moved', () => {
		expect(describeEvent(grade({ letterAfter: 'B' })).body).not.toContain('Letter');
	});

	it('says where a first grade landed when there is nothing to compare with', () => {
		expect(describeEvent(grade({ finalBefore: null, before: null })).body).toBe('100 on Unit 2 Exam · Class grade now 91.5%');
	});

	it('words attendance, missing work and schedule changes for a lock screen', () => {
		expect(
			describeEvent({
				type: 'attendance',
				days: [{ id: '1', date: '2026-09-17', weekday: 'Thursday', marks: [{ period: '4', code: 'OC', type: 'OC', reason: null }] }]
			})
		).toEqual({ title: 'New attendance entry', body: 'Thursday, Period 4: OC' });

		expect(describeEvent(missing)).toEqual({ title: 'Art', body: '1 missing assignment, was 0' });
		expect(describeEvent({ type: 'schedule', added: [], removed: ['Period 3: Y'] })).toEqual({
			title: 'Schedule changed',
			body: 'Dropped Period 3: Y'
		});
	});

	it('names the sender of one message and lists the first three of several', () => {
		expect(describeEvent(one)).toEqual({ title: 'Message from Ms. Lane', body: 'Field trip forms' });
		expect(describeEvent(several)).toEqual({
			title: '4 new messages',
			body: 'Ms. Lane: Field trip forms · Mr. Ortiz: Lab safety · Ms. Lane: Reminder · +1 more'
		});
	});
});

describe('summarize', () => {
	it('passes a lone change straight through', () => {
		expect(summarize(set([grade()]))).toEqual(describeEvent(grade()));
	});

	it('rolls several changes into one notification, course first', () => {
		const s = summarize(set([grade(), missing]));
		expect(s.title).toBe('2 updates in Skylight');
		expect(s.body).toBe('Calculus BC AP: 100 on Unit 2 Exam\nArt: 1 missing assignment, was 0');
	});

	it('caps the list at three and counts the rest', () => {
		const s = summarize(set([grade(), grade(), grade(), grade()]));
		expect(s.title).toBe('4 updates in Skylight');
		expect(s.body.split('\n')).toHaveLength(4);
		expect(s.body.endsWith('\n+1 more')).toBe(true);
	});
});
