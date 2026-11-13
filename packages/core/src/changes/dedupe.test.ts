// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import type { ChangeEvent, ChangeSet, ItemChange } from './diff.js';
import { dropSeen, eventKeys } from './dedupe.js';

const item = (
	name: string,
	earned: number,
	previous: ItemChange['previous'] = null
): ItemChange => ({
	id: name,
	name,
	category: 'Major',
	dueDate: '2026-09-01',
	earned,
	possible: 100,
	previous,
	kind: previous ? 'updated' : 'new'
});

const grade = (...items: ItemChange[]): ChangeEvent => ({
	type: 'grade', courseId: '1', course: 'CALCULUS BC AP', period: 'NW1', items,
	before: 90, after: 91, finalBefore: 90, finalAfter: 91, letterBefore: 'A', letterAfter: 'A'
});

const set = (...events: ChangeEvent[]): ChangeSet => ({ at: '2026-09-17T15:00:00Z', events, gpaBefore: null, gpaAfter: null });

describe('dropSeen', () => {
	it('drops a change the feed already has, so a retried sync does not notify twice', () => {
		const last = set(grade(item('Unit 2 Exam', 100)));
		expect(dropSeen(set(grade(item('Unit 2 Exam', 100))), last)).toBeNull();
	});

	it('keeps whatever is new and passes everything through when there is no feed yet', () => {
		const last = set(grade(item('Unit 2 Exam', 100)));
		const next = set(grade(item('Unit 2 Exam', 100)), { type: 'missing', courseId: '2', course: 'ART', before: 0, after: 1 });
		expect(dropSeen(next, last)!.events.map((e) => e.type)).toEqual(['missing']);
		expect(dropSeen(next, undefined)).toEqual(next);
	});

	it('treats a grade that changes twice in a row as two changes (real double-change-in-one-sync case)', () => {
		const last = set(grade(item('Unit 2 Exam', 85, { earned: 70, possible: 100 })));
		const again = set(grade(item('Unit 2 Exam', 95, { earned: 85, possible: 100 })));
		expect(dropSeen(again, last)).toEqual(again);
	});

	it('does not mistake a removal for the grade it removes', () => {
		const last = set(grade(item('Unit 2 Exam', 100)));
		const gone = set(grade({ ...item('Unit 2 Exam', 100), kind: 'removed' }));
		expect(dropSeen(gone, last)).toEqual(gone);
	});

	it('keys messages by id, so only an unseen one survives', () => {
		const msg = (...ids: string[]): ChangeEvent => ({
			type: 'message',
			messages: ids.map((id) => ({ id, from: 'Ms. Lane', subject: 'Hi', at: null, highPriority: false }))
		});
		expect(eventKeys(msg('7', '8'))).toEqual(['msg|7', 'msg|8']);
		expect(dropSeen(set(msg('7')), set(msg('7')))).toBeNull();
		expect(dropSeen(set(msg('7', '8')), set(msg('7')))).not.toBeNull();
	});
});
