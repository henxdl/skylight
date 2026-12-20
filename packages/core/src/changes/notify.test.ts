// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import type { ChangeEvent, ChangeSet } from './diff.js';
import { DEFAULT_NOTIFY, notifyFilter, readNotifyPrefs } from './notify.js';

const missing: ChangeEvent = { type: 'missing', courseId: '2', course: 'ART', before: 0, after: 1 };
const message: ChangeEvent = {
	type: 'message',
	messages: [{ id: '1', from: 'Ms. Lane', subject: 'Field trip forms', at: null, highPriority: false }]
};
const schedule: ChangeEvent = { type: 'schedule', added: ['Period 8: X'], removed: [] };
const set = (...events: ChangeEvent[]): ChangeSet => ({ at: '2026-11-03T15:00:00Z', events, gpaBefore: 3.8, gpaAfter: 3.7 });

describe('readNotifyPrefs', () => {
	it('turns everything on for a missing or malformed value', () => {
		for (const v of [undefined, null, 'off', 3, [], [false]]) expect(readNotifyPrefs(v)).toEqual(DEFAULT_NOTIFY);
	});

	it('takes only booleans for known kinds', () => {
		expect(readNotifyPrefs({ message: false, grade: 'no', missing: 0, attendance: false, extra: false })).toEqual({
			grade: true,
			missing: true,
			attendance: false,
			message: false
		});
	});

	it('never hands back the shared default object', () => {
		readNotifyPrefs(null).grade = false;
		expect(DEFAULT_NOTIFY.grade).toBe(true);
	});
});

describe('notifyFilter', () => {
	it('treats a semester exam as a new grade', () => {
		const exam: ChangeEvent = { type: 'exam', courseId: '1', course: 'X', period: 'SE2', before: null, after: 90, semBefore: null, semAfter: null };
		expect(notifyFilter(set(exam), DEFAULT_NOTIFY)?.events).toEqual([exam]);
		expect(notifyFilter(set(exam), { ...DEFAULT_NOTIFY, grade: false })).toBeNull();
	});

	it('drops kinds that are switched off and keeps the gpa', () => {
		const r = notifyFilter(set(missing, message), { ...DEFAULT_NOTIFY, message: false });
		expect(r).toEqual({ ...set(missing), events: [missing] });
	});

	it('is null when nothing is left, and always lets old schedule events through', () => {
		const off = { grade: false, missing: false, attendance: false, message: false };
		expect(notifyFilter(set(missing, message), off)).toBeNull();
		expect(notifyFilter(set(schedule), off)!.events).toEqual([schedule]);
	});
});
