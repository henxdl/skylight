// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import {
	PARSE_REV,
	PHOTO_REV,
	districtChanged,
	isFresh,
	bucketCost,
	carriedOver,
	periodReusable,
	photoNeedsFetch,
	reusableHistory
} from './build.js';
import type { Snapshot, SnapshotPeriod } from './types.js';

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

describe('periodReusable', () => {
	const period = (parseRev?: number): SnapshotPeriod => ({
		period: 'NW1',
		term: 'NW1',
		termStart: null,
		termEnd: null,
		skywardPercent: 90,
		assignments: [],
		weights: null,
		...(parseRev != null ? { parseRev } : {})
	});

	it('keeps a recent period read by the current parser whose grade has not moved', () => {
		expect(periodReusable(period(PARSE_REV), '90', '90', true)).toBe(true);
	});

	it('re-reads a period saved before parse revisions existed, even though its grade has not moved', () => {
		expect(periodReusable(period(), '90', '90', true)).toBe(false);
	});

	it('re-reads a period from an older parser', () => {
		expect(periodReusable(period(PARSE_REV - 1), '90', '90', true)).toBe(false);
	});

	it('re-reads when the grade moved, when the data is old, or when there is none', () => {
		expect(periodReusable(period(PARSE_REV), '90', '91', true)).toBe(false);
		expect(periodReusable(period(PARSE_REV), '90', '90', false)).toBe(false);
		expect(periodReusable(undefined, '90', '90', true)).toBe(false);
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
	schedule: null,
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
