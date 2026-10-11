// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { ClassLinkAdfsProvider } from '../skyward/auth/classlink-adfs.js';
import { fetchBrowse, findBrowseKeys, loadScreen } from '../skyward/browse.js';
import type { DistrictConfig } from '../skyward/districts/types.js';
import { fetchAcademicHistory, fetchAttendance, fetchGradeLevel, fetchProfilePhoto, fetchSchedule } from '../skyward/student-data.js';
import { fetchGradeBucket } from '../skyward/grade-bucket-detail.js';
import type { HttpClient } from '../skyward/http/client.js';
import { parseProfile } from '../skyward/parse/profile.js';
import { pruneEnded } from '../skyward/parse/schedule.js';
import { parseStudentGrades } from '../skyward/parse/student-grades.js';
import type { SkywardCredentials } from '../skyward/session.js';
import { bucketToEngine } from '../grades/adapter.js';
import type { Snapshot, SnapshotAssignment, SnapshotCourse, SnapshotPeriod, SnapshotProfile, SyncProgress } from './types.js';

const NINE_WEEKS = /^NW\d/;

// cf workers free plan allows 50 reqs/invocation; sign-in alone is 17 and a cold 8-course sync in NW2 is ~110, so it takes several runs
export const DEFAULT_REQUEST_BUDGET = 46;

const REUSE_MAX_AGE_MS = 86_400_000;

// older than a day is refetched so late grade fixes show up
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

// a continuation run comes seconds after the part it finishes, so that part's extras still hold;
// refetching them every run spent 5 to 11 of the 46 requests that should go to grades
export function carriedOver(previous: Snapshot | null, fresh: boolean): Snapshot | null {
	return fresh && previous?.incomplete ? previous : null;
}

// each panel is a post then skyward's 302, plus the assignments browse in between
export const bucketCost = (skipWeights: boolean): number => (skipWeights ? 3 : 5);

export interface BuildOptions {
	previous?: Snapshot | null;
	// sign-in counts against this too
	budget?: number;
	now?: () => number;
}

// sequential: skyward binds page state to the session
export async function buildSnapshot(
	http: HttpClient,
	district: DistrictConfig,
	credentials: SkywardCredentials,
	onProgress: (p: SyncProgress) => void = () => {},
	options: BuildOptions = {}
): Promise<Snapshot> {
	const budget = options.budget ?? DEFAULT_REQUEST_BUDGET;
	const nowMs = (options.now ?? Date.now)();
	const previous =
		options.previous && options.previous.version === 3 && !districtChanged(options.previous, district.id)
			? options.previous
			: null;
	const canReuse = previous ? isFresh(previous.fetchedAt, nowMs) : false;
	const carry = carriedOver(previous, canReuse);
	const room = (needed: number) => http.totalRequests + needed <= budget;

	onProgress({ stage: 'auth' });
	await new ClassLinkAdfsProvider(district).authenticate({ from: 'credentials', credentials }, http);

	onProgress({ stage: 'grid' });
	const page = await loadScreen(http, district, '/Grading/StudentSection/StudentAccess');
	const key = findBrowseKeys(page.html).find((k) => k.startsWith('StudentGrades-'));
	if (!key) throw new Error('Gradebook grid not found on the Skyward page.');
	const tbl = parseStudentGrades(await fetchBrowse(http, district, page, key));

	// name is free (it's in every page header), photo is at most 2 requests, refreshed daily at most
	const info = parseProfile(page.html);
	let photo = previous?.profile?.photo ?? null;
	let photoRev = previous?.profile?.photoRev;
	if (info?.photoPath && !carry && photoNeedsFetch(previous?.profile, canReuse) && room(2)) {
		const fresh = await fetchProfilePhoto(http, district, info.photoPath).catch(() => null);
		// only stamp the rev on success, so a failed fetch gets retried next time
		if (fresh) {
			photo = fresh;
			photoRev = PHOTO_REV;
		}
	}
	const profile: SnapshotProfile | undefined = info
		? { firstName: info.firstName, lastName: info.lastName, photo, ...(photoRev != null ? { photoRev } : {}) }
		: previous?.profile;

	// best effort: whatever misses the budget keeps its previous value instead of going blank
	const extra = async <T>(stage: SyncProgress['stage'], needed: number, fetcher: () => Promise<T>, fallback: T | null) => {
		if (!room(needed)) return fallback;
		onProgress({ stage } as SyncProgress);
		return fetcher().catch(() => fallback);
	};
	const knownLegend = previous?.attendance?.legend;
	const attendance = carry ? carry.attendance : await extra('attendance', knownLegend ? 3 : 4, () => fetchAttendance(http, district, knownLegend ? { knownLegend } : {}), previous?.attendance ?? null);
	// a cached schedule can still list sections that ended or were dropped since
	const cachedSchedule = previous?.schedule ? pruneEnded(previous.schedule, new Date(nowMs).toISOString().slice(0, 10)) : null;
	const schedule = carry ? cachedSchedule : await extra('schedule', 2, () => fetchSchedule(http, district), cachedSchedule);
	const academicHistory =
		reusableHistory(previous, canReuse) ??
		(carry ? (carry.academicHistory ?? null) : await extra('history', 2, () => fetchAcademicHistory(http, district), previous?.academicHistory ?? null));

	// changes once a year, so a recent copy is kept; a failed read keeps the old value
	const knownLevel = previous?.gradeLevel ?? null;
	const level = carry || (canReuse && knownLevel != null) ? knownLevel : room(2) ? await fetchGradeLevel(http, district).catch(() => knownLevel) : knownLevel;

	const total = tbl.courses.length;
	let missing = 0;
	const courses: SnapshotCourse[] = [];
	for (const [i, c] of tbl.courses.entries()) {
		onProgress({ stage: 'course', done: i, total, label: c.name });
		const before = previous?.courses.find((p) => p.id === c.studentSectionId);
		const course: SnapshotCourse = {
			id: c.studentSectionId,
			code: c.courseCode,
			name: c.name,
			teacher: before?.teacher ?? '',
			schedule: c.scheduleLabel,
			missingAssignments: c.missingAssignments,
			grid: Object.fromEntries(
				Object.entries(c.grades).map(([p, cell]) => [p, { raw: cell.raw, percent: cell.percent }])
			),
			periods: {}
		};

		for (const period of tbl.periods.filter((p) => NINE_WEEKS.test(p) && c.grades[p])) {
			const cell = c.grades[period]!;
			const known: SnapshotPeriod | undefined = before?.periods[period];

			if (known && periodReusable(known, before?.grid[period]?.raw, cell.raw, canReuse)) {
				course.periods[period] = known;
				continue;
			}

			// category weights rarely change, skip the request when we already have them
			const skipWeights = !!known?.weights;
			const base = bucketCost(skipWeights);
			if (!room(base)) {
				missing++;
				if (known) course.periods[period] = known; // stale beats blank
				continue;
			}

			const detail = await fetchGradeBucket(http, district, page, cell, {
				skipWeights,
				// whatever budget is left over, two reqs per details popup (a post, then skyward's 302)
				detailLookups: Math.max(0, Math.floor((budget - http.totalRequests - base) / 2))
			});
			const { items, weights } = bucketToEngine(detail);
			const names = new Map<string, string>();
			for (const cat of detail.categories)
				for (const a of cat.assignments)
					names.set(a.assignmentId ?? `${cat.name}:${a.name}:${a.dueDate ?? ''}`, a.name);
			course.teacher ||= detail.header.teacher;
			course.periods[period] = {
				period,
				term: detail.header.term,
				termStart: detail.header.termStart,
				termEnd: detail.header.termEnd,
				skywardPercent: detail.header.percent,
				assignments: items.map((it): SnapshotAssignment => ({ ...it, name: names.get(it.id) ?? it.id })),
				weights: skipWeights ? known!.weights : weights,
				// only stamped once every flagged assignment was checked, so a cut-short period is read again
				...(detail.detailsComplete ? { parseRev: PARSE_REV } : {})
			};
		}
		courses.push(course);
	}
	onProgress({ stage: 'course', done: total, total, label: '' });

	return {
		version: 3,
		fetchedAt: new Date(nowMs).toISOString(),
		districtId: district.id,
		gridPeriods: tbl.periods,
		courses,
		attendance,
		schedule,
		academicHistory,
		...(level != null ? { gradeLevel: level } : {}),
		...(missing > 0 ? { incomplete: true as const } : {}),
		...(profile ? { profile } : {})
	};
}
