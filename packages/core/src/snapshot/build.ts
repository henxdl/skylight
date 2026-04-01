import { ClassLinkAdfsProvider } from '../skyward/auth/classlink-adfs.js';
import { fetchBrowse, findBrowseKeys, loadScreen } from '../skyward/browse.js';
import type { DistrictConfig } from '../skyward/districts/types.js';
import { fetchGradeBucket } from '../skyward/grade-bucket-detail.js';
import type { HttpClient } from '../skyward/http/client.js';
import { pruneEnded } from '../skyward/parse/schedule.js';
import { parseStudentGrades } from '../skyward/parse/student-grades.js';
import type { SkywardCredentials } from '../skyward/session.js';
import { bucketToEngine } from '../grades/adapter.js';
import type { Snapshot, SnapshotAssignment, SnapshotCourse, SnapshotPeriod, SnapshotProfile, SyncProgress } from './types.js';

const NINE_WEEKS = /^NW\d/;

// cf workers free plan allows 50 reqs/invocation, a full 8-course sync needs ~56, so a second run finishes the rest
export const DEFAULT_REQUEST_BUDGET = 46;

const REUSE_MAX_AGE_MS = 24 * 3600 * 1000;

// a copy older than a day is read again in full, so a teacher fixing an old grade weeks later still shows up
export function isFresh(fetchedAt: string, nowMs: number): boolean {
	return nowMs - Date.parse(fetchedAt) < REUSE_MAX_AGE_MS;
}

// a copy from another district is dropped instead of mixed in, callers can use this to ask the student to re-link
export function districtChanged(previous: Snapshot | null | undefined, districtId: string): boolean {
	return !!previous && previous.districtId !== districtId;
}

// bump to invalidate cached photos; 2 = large thumbnail instead of the ~46px header one
export const PHOTO_REV = 2;

// bump when the parser reads something new; 3 = opens each flagged assignment's popup for No Count
export const PARSE_REV = 3;

export function periodReusable(known: SnapshotPeriod | undefined, rawBefore: string | undefined, rawNow: string, fresh: boolean): boolean {
	return fresh && !!known && known.parseRev === PARSE_REV && rawBefore === rawNow;
}

// earlier years only change when a year ends, so a recent copy is as good as a new one
export function reusableHistory(previous: Snapshot | null, fresh: boolean): Snapshot['academicHistory'] {
	return fresh ? (previous?.academicHistory ?? null) : null;
}

export function photoNeedsFetch(previous: SnapshotProfile | undefined, fresh: boolean): boolean {
	return !previous?.photo || !fresh || previous.photoRev !== PHOTO_REV;
}
