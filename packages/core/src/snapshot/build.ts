// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { ClassLinkAdfsProvider } from '../skyward/auth/classlink-adfs.js';
import { fetchBrowse, findBrowseKeys, loadScreen } from '../skyward/browse.js';
import type { DistrictConfig } from '../skyward/districts/types.js';
import { fetchAcademicHistory, fetchAttendance, fetchGradeLevel, fetchProfilePhoto } from '../skyward/student-data.js';
import { BUCKET_HEADER_COST, fetchBucketHeader, fetchGradeBucket } from '../skyward/grade-bucket-detail.js';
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
import { round, wholePercent, type CategoryWeightInput } from '../grades/calc.js';
import { fillPeriod, groupRows, placeRows, planPeriod, rowsHash, termDates } from './list-merge.js';
import { SyncMeter, outlook, type RequestTap } from './progress.js';
import type { GridCell, Snapshot, SnapshotAssignment, SnapshotCourse, SnapshotPeriod, SnapshotProfile, SyncProgress, SyncStage } from './types.js';

interface Job {
	ci: number;
	nw: string;
	cell: GradeCell;
	known: SnapshotPeriod | undefined;
	rawBefore: string | undefined;
}

const NINE_WEEKS = /^NW\d/;
const EXAM = /^SE\d/;

// requests per sign-in path on the real chain, only steers the bar until sign-in ends
export const AUTH_COST: Record<AuthStart['from'], number> = { credentials: 17, classlink: 6, skyward: 1 };

// the grid screen is a post and skyward's 302, then the browse
const GRID_COST = 3;

// a cold 8-course sync in NW2 is ~110 requests, ~90 of them after sign-in and the grid
const COLD_REST = 90;

// cf workers free plan allows 50 reqs/invocation; sign-in alone is 17 and a cold 8-course sync in NW2 is ~110, so it takes several runs
export const DEFAULT_REQUEST_BUDGET = 46;

export const COLD_SYNC_COST = {
	auth: AUTH_COST.credentials,
	rest: outlook(AUTH_COST.credentials, GRID_COST + COLD_REST, DEFAULT_REQUEST_BUDGET) - AUTH_COST.credentials
};

const REUSE_MAX_AGE_MS = 86_400_000;

// a continuation run follows its first part within seconds, so that part's list still holds
export const CONTINUE_LIST_MS = 5 * 60_000;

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

// bump when the parser reads something new; 7 = dropped kept apart from no count, drop-lowest read from category totals
export const PARSE_REV = 7;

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

// the grid shows whole percents (93.42 reads 93), most new scores never move it
export function listDue(previous: Snapshot | null, moved: boolean, nowMs: number): boolean {
	if (!previous || moved || !previous.listAt) return true;
	return !previous.incomplete || nowMs - Date.parse(previous.listAt) >= CONTINUE_LIST_MS;
}

// a copy saved before attendanceAt existed counts as stale, the read then stamps it
export function attendanceDue(previous: Snapshot | null, nowMs: number): boolean {
	return !previous?.attendanceAt || nowMs - Date.parse(previous.attendanceAt) >= ATTENDANCE_MAX_AGE_MS;
}

export function messagesDue(previous: Snapshot | null, badge: number | null, nowMs: number): boolean {
	if (!previous?.messagesAt || nowMs - Date.parse(previous.messagesAt) >= MESSAGES_MAX_AGE_MS) return true;
	return badge != null && badge !== previous.messagesUnread;
}

// an exact score only moves with its grid cell, so it's read once per cell value
function examDue(prior: GridCell | undefined, raw: string): boolean {
	return !prior?.readAt || prior.raw !== raw;
}

// the grid rounds exams to a whole percent
function examPercent(gridPercent: number, raw: string, panel: number | null): number | null {
	if (panel == null) return null;
	const dp = raw.trim().split('.')[1]?.length ?? 0;
	return round(panel, dp) === gridPercent || (dp === 0 && wholePercent(panel) === gridPercent) ? panel : null;
}

interface ExamJob {
	ci: number;
	se: string;
	cell: GradeCell;
}

function planExams(courses: readonly CourseGrades[], previous: Snapshot | null): ExamJob[] {
	const befores = new Map((previous?.courses ?? []).map((c) => [c.id, c]));
	const jobs: ExamJob[] = [];
	for (const [ci, c] of courses.entries()) {
		for (const [se, cell] of Object.entries(c.grades)) {
			if (!EXAM.test(se) || cell.percent == null) continue;
			if (examDue(befores.get(c.studentSectionId)?.grid[se], cell.raw)) jobs.push({ ci, se, cell });
		}
	}
	return jobs;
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
	tap?: RequestTap;
}

function gridCell(period: string, prior: GridCell | undefined, cell: GradeCell, read: GridCell | undefined): GridCell {
	if (read) return read;
	return EXAM.test(period) && prior?.readAt && prior.raw === cell.raw ? prior : { raw: cell.raw, percent: cell.percent };
}

interface Plan {
	out: Record<string, SnapshotPeriod>[];
	jobs: Job[];
}

function planJobs(
	courses: readonly CourseGrades[],
	nws: readonly string[],
	previous: Snapshot | null,
	rowsBy: ReturnType<typeof groupRows> | null,
	nowMs: number,
	at: string
): Plan {
	const befores = new Map((previous?.courses ?? []).map((c) => [c.id, c]));
	const prevTerms = termDates(previous?.courses ?? []);
	const out: Record<string, SnapshotPeriod>[] = courses.map(() => ({}));
	const jobs: Job[] = [];
	for (const [ci, c] of courses.entries()) {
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
	return { out, jobs };
}

// cached weights skip a request; a list-built copy only borrowed its
const skipsWeights = (j: Job): boolean => !!j.known?.weights && !j.known.listOnly;
const costOf = (jobs: readonly Job[]): number => jobs.reduce((n, j) => n + bucketCost(skipsWeights(j)), 0);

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
		options.previous &&
		options.previous.version === 3 &&
		!districtChanged(options.previous, district.id)
			? options.previous
			: null;
	const canReuse = previous ? isFresh(previous.fetchedAt, nowMs) : false;
	const carry = carriedOver(previous, canReuse);
	const room = (needed: number) => http.totalRequests + needed <= budget;

	const todo = {
		grid: GRID_COST,
		guess: previous ? (listDue(previous, false, nowMs) ? ASSIGNMENT_LIST_COST : 0) : COLD_REST,
		list: 0,
		photo: 0,
		attendance: 0,
		history: 0,
		level: 0,
		jobs: 0,
		exams: 0,
		deferred: 0,
		messages: 0
	};
	const meter = new SyncMeter(http, budget, () => Object.values(todo).reduce((a, b) => a + b, 0), onProgress);
	if (options.tap) options.tap.on = meter.tick;
	const step = (stage: SyncStage, k: keyof typeof todo) => {
		const cost = todo[k];
		todo[k] = 0;
		meter.step(stage, cost);
	};

	const auth = options.auth ?? { from: 'credentials', credentials };
	meter.step('auth', AUTH_COST[auth.from]);
	const session = await new ClassLinkAdfsProvider(district).authenticate(auth, http);
	options.onSession?.(session, http);

	step('grid', 'grid');
	const page = await loadScreen(http, district, '/Grading/StudentSection/StudentAccess');
	const key = findBrowseKeys(page.html).find((k) => k.startsWith('StudentGrades-'));
	if (!key) throw new SkywardError('parse', 'Gradebook grid not found on the Skyward page.', { step: 'grid:key' });
	const tbl = parseStudentGrades(await fetchBrowse(http, district, page, key));

	const at = new Date(nowMs).toISOString();
	const nws = tbl.periods.filter((p) => NINE_WEEKS.test(p));
	const knownLegend = previous?.attendance?.legend;
	const knownLevel = previous?.gradeLevel ?? null;
	const badge = parseUnreadBadge(page.html);
	const wantList = listDue(previous, !!previous && gridMoved(previous, tbl.courses), nowMs);
	// name comes free in the page header, reparsed hourly; the photo costs 2, refreshed daily
	const profiled = !!previous?.profile && !photoNeedsFetch(previous.profile, canReuse) && !listDue(previous, false, nowMs);
	const info = profiled ? null : parseProfile(page.html);
	const photoPath = !carry && photoNeedsFetch(previous?.profile, canReuse) ? (info?.photoPath ?? null) : null;
	const wantHistory = !carry && reusableHistory(previous, canReuse) == null;
	const wantLevel = !carry && !(canReuse && knownLevel != null);
	Object.assign(todo, {
		guess: 0,
		list: wantList ? ASSIGNMENT_LIST_COST : 0,
		photo: photoPath ? 2 : 0,
		attendance: !carry && attendanceDue(previous, nowMs) ? (knownLegend ? 3 : 4) : 0,
		history: wantHistory ? 2 : 0,
		level: wantLevel ? 2 : 0,
		// grid-only guess, replanned once the list is in
		jobs: costOf(planJobs(tbl.courses, nws, previous, null, nowMs, at).jobs),
		exams: planExams(tbl.courses, previous).length * BUCKET_HEADER_COST,
		messages: messagesDue(previous, badge, nowMs) ? MESSAGES_COST : 0
	});
	meter.plan();
	meter.tick();

	// one screen with every assignment, tells which periods really changed before any bucket is opened
	let list: ListAssignment[] | null = null;
	if (wantList && room(ASSIGNMENT_LIST_COST)) {
		step('grid', 'list');
		const got = await fetchAssignmentList(http, district).catch(() => null);
		// the current-term filter can't say where older rows went, so that falls back to grid-only like a failed read
		if (got?.filter === 'AllYear') list = got.items;
	}
	todo.list = 0;

	let photo = previous?.profile?.photo ?? null;
	let photoRev = previous?.profile?.photoRev;
	if (photoPath && room(2)) {
		step('grid', 'photo');
		const fresh = await fetchProfilePhoto(http, district, photoPath).catch(() => null);
		// only stamp the rev on success, so a failed fetch gets retried next time
		if (fresh) {
			photo = fresh;
			photoRev = PHOTO_REV;
		}
	}
	const profile: SnapshotProfile | undefined = info
		? { firstName: info.firstName, lastName: info.lastName, photo, ...(photoRev != null ? { photoRev } : {}) }
		: previous?.profile;
	todo.photo = 0;

	// best effort: whatever misses the budget keeps its previous value instead of going blank
	const extra = async <T>(stage: 'attendance' | 'history', needed: number, fetcher: () => Promise<T>, fallback: T | null) => {
		if (!room(needed)) {
			todo[stage] = 0;
			return fallback;
		}
		step(stage, stage);
		return fetcher().catch(() => fallback);
	};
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
	let level = knownLevel;
	if (wantLevel && room(2)) {
		step(meter.stage, 'level');
		level = await fetchGradeLevel(http, district).catch(() => knownLevel);
	}
	todo.level = 0;

	const befores = new Map((previous?.courses ?? []).map((c) => [c.id, c]));
	const rowsBy = list ? groupRows(list, tbl.courses.map((c) => ({ id: c.studentSectionId, name: c.name }))) : null;
	const { out, jobs } = planJobs(tbl.courses, nws, previous, rowsBy, nowMs, at);
	todo.jobs = costOf(jobs);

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
		const skipWeights = skipsWeights(j);
		const base = bucketCost(skipWeights);
		todo.jobs -= base;
		if (!room(base)) {
			todo.deferred += base;
			missing++;
			resumeFrom ??= c.studentSectionId;
			// stale beats blank, but it keeps the cell it was read against so the next run still sees it moved
			if (j.known) out[j.ci]![j.nw] = { ...j.known, readRaw: j.known.readRaw ?? j.rawBefore ?? '' };
			continue;
		}

		// two reqs per details popup (a post, then skyward's 302), capped so one course can't eat the rest
		const spare = budget - http.totalRequests - base - (skipWeights ? 2 : 0);
		const known = j.known?.weights;
		meter.step('course', base, { label: c.name, n: i + 1, of: jobs.length });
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
			todo.deferred += base;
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

	const exams = new Map<string, GridCell>();
	const examJobs = planExams(tbl.courses, previous);
	todo.exams = examJobs.length * BUCKET_HEADER_COST;
	for (const [i, j] of examJobs.entries()) {
		const c = tbl.courses[j.ci]!;
		todo.exams -= BUCKET_HEADER_COST;
		if (!room(BUCKET_HEADER_COST)) {
			todo.deferred += BUCKET_HEADER_COST;
			missing++;
			continue;
		}
		meter.step('course', BUCKET_HEADER_COST, { label: c.name, n: i + 1, of: examJobs.length });
		let panel: number | null;
		try {
			panel = (await fetchBucketHeader(http, district, page, j.cell)).percent;
		} catch (e) {
			// the grid's whole percent is still right, so a bad exam panel skips the rest instead of failing the sync
			if (!panelSkippable(e)) throw e;
			todo.exams = 0;
			break;
		}
		const exact = examPercent(j.cell.percent!, j.cell.raw, panel);
		exams.set(`${j.ci}:${j.se}`, { raw: j.cell.raw, percent: exact ?? j.cell.percent, readAt: at });
	}

	let messages = previous?.messages;
	let messagesAt = previous?.messagesAt;
	let messagesUnread = previous?.messagesUnread;
	if (todo.messages && room(MESSAGES_COST)) {
		step('finish', 'messages');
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
			grid: Object.fromEntries(Object.entries(c.grades).map(([p, cell]) => [p, gridCell(p, before?.grid[p], cell, exams.get(`${ci}:${p}`))])),
			periods
		};
	});
	const listAt = list ? at : previous?.listAt;
	// an inbox read that missed the budget only gets a continuation run if grades missed it too
	if (!missing) todo.messages = 0;
	meter.step('finish', 0);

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
