// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import {
	ATTENDANCE_MAX_AGE_MS,
	MESSAGES_MAX_AGE_MS,
	PHOTO_REV,
	attendanceDue,
	districtChanged,
	isFresh,
	bucketCost,
	carriedOver,
	gridMoved,
	listDue,
	messagesDue,
	photoNeedsFetch,
	reusableHistory
} from './build.js';
import type { CourseGrades } from '../skyward/parse/student-grades.js';
import type { Snapshot } from './types.js';

const profile = (photo: string | null, photoRev?: number) => ({
	firstName: 'A',
	lastName: 'B',
	photo,
	...(photoRev != null ? { photoRev } : {})
});

describe('photoNeedsFetch', () => {
	it('reuses a current photo inside the daily window', () => {
		expect(photoNeedsFetch(profile('data:x', PHOTO_REV), true)).toBe(false);
	});

	it('refetches once the daily window has passed', () => {
		expect(photoNeedsFetch(profile('data:x', PHOTO_REV), false)).toBe(true);
	});

	it('refetches a photo saved before revisions existed, even inside the window', () => {
		expect(photoNeedsFetch(profile('data:x'), true)).toBe(true);
	});

	it('refetches a photo from an older revision of the fetch', () => {
		expect(photoNeedsFetch(profile('data:x', PHOTO_REV - 1), true)).toBe(true);
	});

	it('fetches when there is no photo or no previous profile', () => {
		expect(photoNeedsFetch(profile(null, PHOTO_REV), true)).toBe(true);
		expect(photoNeedsFetch(undefined, true)).toBe(true);
	});
});

const snap = (
	districtId: string,
	academicHistory: Snapshot['academicHistory'] = null
): Snapshot => ({
	version: 3,
	fetchedAt: '2026-09-01T12:00:00.000Z',
	districtId,
	gridPeriods: [],
	courses: [],
	attendance: null,
	academicHistory
});

describe('isFresh', () => {
	const at = Date.parse('2026-09-01T12:00:00.000Z');

	it('trusts a copy from earlier the same day', () => {
		expect(isFresh('2026-09-01T12:00:00.000Z', at + 3_600_000)).toBe(true);
	});

	it('goes stale a day after the last sync, so a corrected old grade gets picked up', () => {
		expect(isFresh('2026-09-01T12:00:00.000Z', at + 86_400_000)).toBe(false);
	});
});

describe('districtChanged', () => {
	it('flags a saved copy from another district (student changed schools mid-year)', () => {
		expect(districtChanged(snap('other-isd'), 'plano-isd-tx')).toBe(true);
	});

	it('is quiet for the same district or a first sync', () => {
		expect(districtChanged(snap('plano-isd-tx'), 'plano-isd-tx')).toBe(false);
		expect(districtChanged(null, 'plano-isd-tx')).toBe(false);
	});
});

describe('reusableHistory', () => {
	const history = { terms: [] };

	it('hands back the saved history while the copy is fresh', () => {
		expect(reusableHistory(snap('plano-isd-tx', history), true)).toBe(history);
	});

	it('reads it again once the copy is stale or there is none', () => {
		expect(reusableHistory(snap('plano-isd-tx', history), false)).toBeNull();
		expect(reusableHistory(null, true)).toBeNull();
	});
});

describe('carriedOver', () => {
	const part = (): Snapshot => ({ ...snap('plano-isd-tx'), incomplete: true });

	it('carries a fresh incomplete part into the run that finishes it', () => {
		const p = part();
		expect(carriedOver(p, true)).toBe(p);
	});

	it('refetches for a whole copy, a stale one, or none', () => {
		expect(carriedOver(snap('plano-isd-tx'), true)).toBeNull();
		expect(carriedOver(part(), false)).toBeNull();
		expect(carriedOver(null, true)).toBeNull();
	});
});

describe('bucketCost', () => {
	// skyward 302s every panel post for host normalisation, see fetchPanel
	it('counts both panels as two requests each, plus the browse', () => {
		expect(bucketCost(false)).toBe(5);
		expect(bucketCost(true)).toBe(3);
	});
});

describe('gridMoved', () => {
	const row = (id: string, raw: string): CourseGrades => ({
		studentSectionId: id,
		studentSectionHash: null,
		courseCode: id,
		name: id,
		scheduleLabel: '',
		missingAssignments: 0,
		grades: raw ? { NW1: { raw, percent: Number(raw), bucketId: '1', bucketHash: null, postData: null } } : {}
	});
	const prev = (raw: string): Snapshot => ({
		...snap('plano-isd-tx'),
		courses: [{ id: 'A', code: 'A', name: 'A', teacher: '', schedule: '', missingAssignments: 0, grid: { NW1: { raw, percent: 90 } }, periods: {} }]
	});

	it('is quiet when every cell reads the same', () => {
		expect(gridMoved(prev('90'), [row('A', '90')])).toBe(false);
	});

	it('notices a moved cell, a cell going blank, and a new course', () => {
		expect(gridMoved(prev('90'), [row('A', '91')])).toBe(true);
		expect(gridMoved(prev('90'), [row('A', '')])).toBe(true);
		expect(gridMoved(prev('90'), [row('A', '90'), row('B', '80')])).toBe(true);
	});
});

describe('listDue', () => {
	const at = Date.parse('2026-10-29T12:00:00.000Z');
	const withList = (listAt?: string): Snapshot => ({ ...snap('plano-isd-tx'), ...(listAt ? { listAt } : {}) });

	it('reads the list on a first sync, after a grid change, or when there is no list read yet', () => {
		expect(listDue(null, false, at)).toBe(true);
		expect(listDue(withList('2026-10-29T11:59:00.000Z'), true, at)).toBe(true);
		expect(listDue(withList(), false, at)).toBe(true);
	});

	it('rereads it on a quiet grid too, a whole-percent cell hides most new scores (real 93.42 shown as 93)', () => {
		expect(listDue(withList('2026-10-29T11:59:59.000Z'), false, at)).toBe(true);
	});

	it('lets a continuation run reuse the list its first part just read', () => {
		const part = (listAt: string): Snapshot => ({ ...withList(listAt), incomplete: true });
		expect(listDue(part('2026-10-29T11:59:00.000Z'), false, at)).toBe(false);
		expect(listDue(part('2026-10-29T11:50:00.000Z'), false, at)).toBe(true);
	});
});

describe('attendanceDue', () => {
	const at = Date.parse('2026-10-29T12:00:00.000Z');
	const read = (attendanceAt?: string): Snapshot => ({ ...snap('plano-isd-tx'), ...(attendanceAt ? { attendanceAt } : {}) });

	it('reads on a first sync and for a copy saved before attendanceAt existed', () => {
		expect(attendanceDue(null, at)).toBe(true);
		expect(attendanceDue(read(), at)).toBe(true);
	});

	it(`keeps a read younger than ${ATTENDANCE_MAX_AGE_MS / 3_600_000} hours, rereads after`, () => {
		expect(attendanceDue(read('2026-10-29T09:00:00.000Z'), at)).toBe(false);
		expect(attendanceDue(read('2026-10-29T08:00:00.000Z'), at)).toBe(true);
	});
});

describe('messagesDue', () => {
	const at = Date.parse('2026-10-29T12:00:00.000Z');
	const read = (messagesAt?: string, messagesUnread?: number): Snapshot => ({
		...snap('plano-isd-tx'),
		...(messagesAt ? { messagesAt } : {}),
		...(messagesUnread != null ? { messagesUnread } : {})
	});
	const fresh = '2026-10-29T09:00:00.000Z';

	it('reads on a first sync and for a copy saved before messages existed', () => {
		expect(messagesDue(null, 0, at)).toBe(true);
		expect(messagesDue(read(), 0, at)).toBe(true);
	});

	it('spends nothing while the badge holds, rereads when it moves either way', () => {
		expect(messagesDue(read(fresh, 1), 1, at)).toBe(false);
		expect(messagesDue(read(fresh, 1), 2, at)).toBe(true);
		expect(messagesDue(read(fresh, 1), 0, at)).toBe(true);
	});

	it(`goes by age alone with no badge, rereading after ${MESSAGES_MAX_AGE_MS / 3_600_000} hours`, () => {
		expect(messagesDue(read(fresh, 1), null, at)).toBe(false);
		expect(messagesDue(read('2026-10-29T08:00:00.000Z', 1), null, at)).toBe(true);
	});
});
