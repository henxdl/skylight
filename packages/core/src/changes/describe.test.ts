import { describe, expect, it } from 'vitest';
import { briefEvent } from './describe.js';
import type { ChangeEvent, ChangeSet, ItemChange } from './diff.js';

const item = (over: Partial<ItemChange> = {}): ItemChange => ({
	name: 'Unit 2 Exam', category: 'Major', dueDate: null, earned: 100, possible: 100, previous: null, kind: 'new', ...over
});

const grade = (over: Partial<Extract<ChangeEvent, { type: 'grade' }>> = {}): ChangeEvent => ({
	type: 'grade', courseId: '1', course: 'CALCULUS BC AP', period: 'NW1',
	items: [item()],
	before: 90.34, after: 91.47, finalBefore: 90.34, finalAfter: 91.47, letterBefore: 'A', letterAfter: 'A', ...over
});

const missing: ChangeEvent = { type: 'missing', courseId: '2', course: 'ART', before: 0, after: 1 };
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
});


