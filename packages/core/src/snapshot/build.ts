// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { ClassLinkAdfsProvider } from '../skyward/auth/classlink-adfs.js';
import { fetchBrowse, findBrowseKeys, loadScreen } from '../skyward/browse.js';
import type { DistrictConfig } from '../skyward/districts/types.js';
import { fetchAcademicHistory, fetchAttendance, fetchGradeLevel, fetchProfilePhoto } from '../skyward/student-data.js';
import { fetchGradeBucket } from '../skyward/grade-bucket-detail.js';
import { ASSIGNMENT_LIST_COST, fetchAssignmentList } from '../skyward/assignment-list.js';
import type { HttpClient } from '../skyward/http/client.js';
import { MESSAGES_COST, fetchMessages } from '../skyward/messages.js';
import type { ListAssignment } from '../skyward/parse/assignment-list.js';
import { parseUnreadBadge } from '../skyward/parse/messages.js';
import { parseProfile } from '../skyward/parse/profile.js';
import { parseStudentGrades, type CourseGrades, type GradeCell } from '../skyward/parse/student-grades.js';
import { SkywardError } from '../skyward/errors.js';
import { isSessionLost, type AuthStart, type SkywardCredentials, type SkywardSession } from '../skyward/session.js';
import { bucketToEngine } from '../grades/adapter.js';
import type { CategoryWeightInput } from '../grades/calc.js';
import { fillPeriod, groupRows, placeRows, planPeriod, rowsHash, termDates } from './list-merge.js';
import type { Snapshot, SnapshotAssignment, SnapshotCourse, SnapshotPeriod, SnapshotProfile, SyncProgress } from './types.js';

interface Job {
	ci: number;
	nw: string;
	cell: GradeCell;
	known: SnapshotPeriod | undefined;
	rawBefore: string | undefined;
}

const NINE_WEEKS = /^NW\d/;

// cf workers free plan allows 50 reqs/invocation; sign-in alone is 17 and a cold 8-course sync in NW2 is ~110, so it takes several runs
export const DEFAULT_REQUEST_BUDGET = 46;

const REUSE_MAX_AGE_MS = 86_400_000;

// a quiet grid can still hide an ungraded new assignment or a score that didn't move the average,
// so the list is reread hourly even when nothing on the grid changed
export const LIST_MAX_AGE_MS = 3_600_000;

// absences get entered through the day, a few reads a day is plenty for the exemption count and the activity feed
export const ATTENDANCE_MAX_AGE_MS = 4 * 3_600_000;

// the badge misses a message read and another arriving between checks
export const MESSAGES_MAX_AGE_MS = 4 * 3_600_000;

// popups for flagged assignments, per period; one course full of flags would otherwise spend the whole budget
export const MAX_DETAIL_LOOKUPS = 6;

// more bad panels than this in one run means the session is the problem, not the panels
export const MAX_BAD_PANELS = 2;

// one course's panel failing shouldn't fail every other course's sync
export function panelSkippable(e: unknown): boolean {
	return e instanceof SkywardError && !isSessionLost(e) && (e.kind === 'protocol' || e.kind === 'parse');
}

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

// any cell, course added or dropped since the last snapshot
export function gridMoved(previous: Snapshot, courses: readonly CourseGrades[]): boolean {
	if (previous.courses.length !== courses.length) return true;
	const before = new Map(previous.courses.map((c) => [c.id, c.grid]));
	return courses.some((c) => {
		const grid = before.get(c.studentSectionId);
		const cells = Object.entries(c.grades);
		return !grid || cells.length !== Object.keys(grid).length || cells.some(([p, cell]) => grid[p]?.raw !== cell.raw);
	});
}

export function listDue(previous: Snapshot | null, moved: boolean, nowMs: number): boolean {
	return !previous || moved || !previous.listAt || nowMs - Date.parse(previous.listAt) >= LIST_MAX_AGE_MS;
}

// a copy saved before attendanceAt existed counts as stale, the read then stamps it
export function attendanceDue(previous: Snapshot | null, nowMs: number): boolean {
	return !previous?.attendanceAt || nowMs - Date.parse(previous.attendanceAt) >= ATTENDANCE_MAX_AGE_MS;
}

export function messagesDue(previous: Snapshot | null, badge: number | null, nowMs: number): boolean {
	if (!previous?.messagesAt || nowMs - Date.parse(previous.messagesAt) >= MESSAGES_MAX_AGE_MS) return true;
	return badge != null && badge !== previous.messagesUnread;
}

// a blank nine-weeks borrows the closest earlier one's weights until its bucket can be read
function earlierWeights(periods: Readonly<Record<string, SnapshotPeriod>>, nws: readonly string[], nw: string): CategoryWeightInput[] | null {
	for (let i = nws.indexOf(nw) - 1; i >= 0; i--) {
		const w = periods[nws[i]!]?.weights;
		if (w) return w;
	}
	return null;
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
	// where sign-in resumes from, defaults to a full credentials login
	auth?: AuthStart;
	// handed what sign-in returned, once, so the caller can keep the session for a later run
	onSession?: (s: SkywardSession, http: HttpClient) => void;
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
	const session = await new ClassLinkAdfsProvider(district).authenticate(options.auth ?? { from: 'credentials', credentials }, http);
	options.onSession?.(session, http);

	onProgress({ stage: 'grid' });
	const page = await loadScreen(http, district, '/Grading/StudentSection/StudentAccess');
	const key = findBrowseKeys(page.html).find((k) => k.startsWith('StudentGrades-'));
	if (!key) throw new Error('Gradebook grid not found on the Skyward page.');
	const tbl = parseStudentGrades(await fetchBrowse(http, district, page, key));

	// one screen with every assignment, tells which periods really changed before any bucket is opened
	let list: ListAssignment[] | null = null;
	if (listDue(previous, !!previous && gridMoved(previous, tbl.courses), nowMs) && room(ASSIGNMENT_LIST_COST)) {
		const got = await fetchAssignmentList(http, district).catch(() => null);
		// the current-term filter can't say where older rows went, so that falls back to grid-only like a failed read
		if (got?.filter === 'AllYear') list = got.items;
	}

	// name is free (it's in every page header), photo is at most 2 requests, refreshed daily at most
	// the whole page gets parsed for this, an hourly read keeps a name change close enough
	const profiled = !!previous?.profile && !photoNeedsFetch(previous.profile, canReuse) && !listDue(previous, false, nowMs);
	const info = profiled ? null : parseProfile(page.html);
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
	let attendance = previous?.attendance ?? null;
	let attendanceAt = previous?.attendanceAt;
	if (!carry && attendanceDue(previous, nowMs)) {
		const got = await extra('attendance', knownLegend ? 3 : 4, () => fetchAttendance(http, district, knownLegend ? { knownLegend } : {}), null);
		// only stamped on success, so a failed or skipped read is tried again next run
		if (got) {
			attendance = got;
			attendanceAt = new Date(nowMs).toISOString();
		}
	}
	const academicHistory =
		reusableHistory(previous, canReuse) ??
		(carry ? (carry.academicHistory ?? null) : await extra('history', 2, () => fetchAcademicHistory(http, district), previous?.academicHistory ?? null));

	// changes once a year, so a recent copy is kept; a failed read keeps the old value
	const knownLevel = previous?.gradeLevel ?? null;
	const level = carry || (canReuse && knownLevel != null) ? knownLevel : room(2) ? await fetchGradeLevel(http, district).catch(() => knownLevel) : knownLevel;

	const at = new Date(nowMs).toISOString();
	const nws = tbl.periods.filter((p) => NINE_WEEKS.test(p));
	const befores = new Map((previous?.courses ?? []).map((c) => [c.id, c]));
	const rowsBy = list ? groupRows(list, tbl.courses.map((c) => ({ id: c.studentSectionId, name: c.name }))) : null;
	const prevTerms = termDates(previous?.courses ?? []);

	// keep or list-update what holds, queue a bucket read for the rest
	const out: Record<string, SnapshotPeriod>[] = tbl.courses.map(() => ({}));
	const jobs: Job[] = [];
	for (const [ci, c] of tbl.courses.entries()) {
		const before = befores.get(c.studentSectionId);
		const rows = rowsBy?.get(c.studentSectionId);
		const placed = rows ? placeRows(rows, before?.periods ?? {}, nws, prevTerms) : null;
		for (const nw of nws) {
			const cell = c.grades[nw];
			if (!cell) continue;
			const prior = before?.periods[nw];
			// copies from before readAt existed count from the snapshot they were saved in
			const known = prior && !prior.readAt && previous ? { ...prior, readAt: previous.fetchedAt } : prior;
			const rawBefore = before?.grid[nw]?.raw;
			const plan = planPeriod({
				known,
				raw: cell.raw,
				rawBefore,
				rows: placed ? (placed.get(nw) ?? []) : null,
				fresh: !!known?.readAt && isFresh(known.readAt, nowMs),
				rev: PARSE_REV,
				at
			});
			if (plan.kind === 'keep') out[ci]![nw] = plan.period;
			else jobs.push({ ci, nw, cell, known, rawBefore });
		}
	}

	// changed periods we already show go before brand-new ones, and the course that missed last time goes first
	const n = tbl.courses.length;
	const start = Math.max(0, tbl.courses.findIndex((c) => c.studentSectionId === previous?.resumeFrom));
	const rank = (ci: number) => (ci - start + n) % n;
	const fresher = (j: Job) => (!j.known || j.known.listOnly ? 1 : 0);
	jobs.sort((a, b) => fresher(a) - fresher(b) || rank(a.ci) - rank(b.ci));

	let missing = 0;
	let badPanels = 0;
	let resumeFrom: string | undefined;
	const read = new Set<string>();
	const teachers = new Map<number, string>();
	for (const [i, j] of jobs.entries()) {
		const c = tbl.courses[j.ci]!;
		onProgress({ stage: 'course', done: i, total: jobs.length, label: c.name });
		// category weights rarely change, skip the request when we already have them; a list-built copy only borrowed its
		const skipWeights = !!j.known?.weights && !j.known.listOnly;
		const base = bucketCost(skipWeights);
		if (!room(base)) {
			missing++;
			resumeFrom ??= c.studentSectionId;
			// stale beats blank, but it keeps the cell it was read against so the next run still sees it moved
			if (j.known) out[j.ci]![j.nw] = { ...j.known, readRaw: j.known.readRaw ?? j.rawBefore ?? '' };
			continue;
		}

		// two reqs per details popup (a post, then skyward's 302), capped so one course can't eat the rest
		const spare = budget - http.totalRequests - base - (skipWeights ? 2 : 0);
		const known = j.known?.weights;
		let detail: Awaited<ReturnType<typeof fetchGradeBucket>>;
		try {
			detail = await fetchGradeBucket(http, district, page, j.cell, {
				skipWeights,
				detailLookups: Math.min(MAX_DETAIL_LOOKUPS, Math.max(0, Math.floor(spare / 2))),
				// a new category costs one more panel for the weights, only offered when it fits
				...(skipWeights && known && room(base + 2) ? { knownCategories: known.map((w) => w.category) } : {})
			});
		} catch (e) {
			if (!panelSkippable(e) || ++badPanels > MAX_BAD_PANELS) throw e;
			missing++;
			resumeFrom ??= c.studentSectionId;
			if (j.known) out[j.ci]![j.nw] = { ...j.known, readRaw: j.known.readRaw ?? j.rawBefore ?? '' };
			continue;
		}
		const { items, weights } = bucketToEngine(detail);
		const flat = detail.categories.flatMap((cat) => cat.assignments);
		const used = detail.weights || !skipWeights ? weights : known!;
		// a category the cached weights miss and the budget couldn't refresh gets the period read again
		const covered = new Set((used ?? []).map((w) => w.category.trim().toLowerCase()));
		const uncovered = !!used && detail.categories.some((cat) => cat.assignments.length > 0 && !covered.has(cat.name.trim().toLowerCase()));
		if (!teachers.has(j.ci)) teachers.set(j.ci, detail.header.teacher);
		read.add(`${j.ci}:${j.nw}`);
		out[j.ci]![j.nw] = {
			period: j.nw,
			term: detail.header.term,
			termStart: detail.header.termStart,
			termEnd: detail.header.termEnd,
			skywardPercent: detail.header.percent,
			assignments: items.map((it, k): SnapshotAssignment => ({ ...it, name: flat[k]?.name ?? it.id })),
			weights: used,
			// only stamped once every flagged assignment was checked, so a cut-short period is read again
			...(detail.detailsComplete && !uncovered ? { parseRev: PARSE_REV } : {}),
			readRaw: j.cell.raw,
			readAt: at
		};
	}
	onProgress({ stage: 'course', done: jobs.length, total: jobs.length, label: '' });

	const badge = parseUnreadBadge(page.html);
	let messages = previous?.messages;
	let messagesAt = previous?.messagesAt;
	let messagesUnread = previous?.messagesUnread;
	if (messagesDue(previous, badge, nowMs) && room(MESSAGES_COST)) {
		const got = await fetchMessages(http, district).catch(() => null);
		// only stamped on success, so a failed or skipped read is tried again next run
		if (got) {
			messages = got;
			messagesAt = new Date(nowMs).toISOString();
			messagesUnread = badge ?? undefined;
		}
	}

	// this run's reads first, they're the newest word on the nine-weeks dates
	const terms = termDates([...out.map((periods) => ({ periods })), ...(previous?.courses ?? [])]);
	const courses: SnapshotCourse[] = tbl.courses.map((c, ci) => {
		const before = befores.get(c.studentSectionId);
		const rows = rowsBy?.get(c.studentSectionId);
		const placed = rows ? placeRows(rows, out[ci]!, nws, terms) : null;
		const periods: Record<string, SnapshotPeriod> = {};
		for (const nw of nws) {
			const p = out[ci]![nw];
			if (p) {
				// a bucket read this run takes this run's list as its baseline
				periods[nw] = placed && read.has(`${ci}:${nw}`) ? { ...p, listHash: rowsHash(placed.get(nw) ?? []) } : p;
				continue;
			}
			if (c.grades[nw]) continue;
			// blank cell: nothing graded yet, so skyward gives it no bucket link and only the list shows its assignments
			const prior = before?.periods[nw];
			const rs = placed?.get(nw);
			if (rs?.length) periods[nw] = fillPeriod(nw, rs, prior, earlierWeights(periods, nws, nw), terms.get(nw), at);
			else if (!placed && prior?.listOnly) periods[nw] = prior;
		}
		return {
			id: c.studentSectionId,
			code: c.courseCode,
			name: c.name,
			teacher: before?.teacher || teachers.get(ci) || '',
			schedule: c.scheduleLabel,
			missingAssignments: c.missingAssignments,
			grid: Object.fromEntries(Object.entries(c.grades).map(([p, cell]) => [p, { raw: cell.raw, percent: cell.percent }])),
			periods
		};
	});
	const listAt = list ? at : previous?.listAt;

	return {
		version: 3,
		fetchedAt: new Date(nowMs).toISOString(),
		districtId: district.id,
		gridPeriods: tbl.periods,
		courses,
		attendance,
		...(attendanceAt ? { attendanceAt } : {}),
		...(messages ? { messages } : {}),
		...(messagesAt ? { messagesAt } : {}),
		...(messagesUnread != null ? { messagesUnread } : {}),
		academicHistory,
		...(level != null ? { gradeLevel: level } : {}),
		...(missing > 0 ? { incomplete: true as const } : {}),
		...(profile ? { profile } : {}),
		...(listAt ? { listAt } : {}),
		...(resumeFrom ? { resumeFrom } : {})
	};
}
