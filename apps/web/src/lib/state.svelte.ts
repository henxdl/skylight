import { diffSnapshots, type ChangeSet, type Snapshot, type SnapshotAssignment, type SyncProgress, type WhatIf } from '@skylight/core';
import { latestPeriod, selectablePeriods, type CourseWhatIf } from './derive';
import { showDesktop } from './notify';
import { describeProgress, progressFraction, runSync, type Credentials } from './sync';

// signed in: state lives server-side. guest: sessionStorage, localStorage only if "remember" is on
const K = {
	snap: 'skylight:snapshot',
	user: 'skylight:username',
	remember: 'skylight:remember',
	last: 'skylight:last',
	activity: 'skylight:activity',
	seen: 'skylight:seen',
	desktop: 'skylight:desktop'
} as const;

const MAX_ACTIVITY = 50;

type Store = 'session' | 'local';
const store = (w: Store) => (w === 'session' ? sessionStorage : localStorage);

function read<T>(where: Store, key: string): T | null {
	try {
		const raw = store(where).getItem(key);
		return raw ? (JSON.parse(raw) as T) : null;
	} catch {
		return null;
	}
}
function getRaw(where: Store, key: string): string | null {
	try {
		return store(where).getItem(key);
	} catch {
		return null;
	}
}
function write(where: Store, key: string, val: unknown): void {
	try {
		store(where).setItem(key, typeof val === 'string' ? val : JSON.stringify(val));
	} catch {
		/* blocked or full; the in-memory copy still works for this page load */
	}
}
function drop(where: Store, ...keys: string[]): void {
	try {
		for (const k of keys) store(where).removeItem(k);
	} catch {}
}



export class ApiError extends Error {
	constructor(message: string, readonly status: number, readonly code: string | undefined) {
		super(message);
	}
}

export async function apiCall<T = Record<string, unknown>>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
	const res = await fetch(path, {
		method,
		headers: body === undefined ? {} : { 'content-type': 'application/json' },
		...(body === undefined ? {} : { body: JSON.stringify(body) })
	});
	const data = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string };
	if (!res.ok) throw new ApiError(data.error ?? `Request failed (HTTP ${res.status}).`, res.status, data.code);
	return data;
}

const MIN_GAP_MS = 60 * 1000;

class AppState {
	snapshot = $state<Snapshot | null>(null);
	period = $state<string>('NW1');
	whatIf = $state<Record<string, CourseWhatIf>>({});
	ready = $state(false);
	activity = $state<ChangeSet[]>([]);
	seenAt = $state('');
	toast = $state<ChangeSet | null>(null); // shown as a banner till dismissed
	remember = $state(false);
	desktopAlerts = $state(false);
	autoCheck = $state(false);
	hasCredentials = $state(false);
	syncing = $state(false);
	syncError = $state('');
	lastChecked = $state('');

	#creds: Credentials | null = null;
	#lastRun = 0;
	#queued: ReturnType<typeof setTimeout> | null = null;
	#timer: ReturnType<typeof setInterval> | null = null;

	get unseen(): ChangeSet[] {
		return this.activity.filter((c) => c.at > this.seenAt);
	}

	get unread(): number {
		return this.unseen.length;
	}

	get canRefresh(): boolean {
		return this.hasCredentials;
	}

	load(): Promise<void> {
		this.remember = getRaw('local', K.remember) === '1';
		this.desktopAlerts =
			getRaw('local', K.desktop) === '1' && typeof Notification !== 'undefined' && Notification.permission === 'granted';
		this.seenAt = getRaw('local', K.seen) ?? '';
		if (this.remember) this.activity = read<ChangeSet[]>('local', K.activity) ?? [];
		const s = read<Snapshot>('session', K.snap);
		if (s && s.version === 3) {
			this.snapshot = s;
			this.period = latestPeriod(s);
		}
		this.ready = true;
		return Promise.resolve();
	}

	private announce(set: ChangeSet) {
		this.toast = set;
		if (this.desktopAlerts && document.hidden) showDesktop(set);
	}

	apply(next: Snapshot) {
		// first sync of a tab compares against what the device remembered, if it was asked to
		const prev = this.snapshot ?? (this.remember ? read<Snapshot>('local', K.last) : null);
		if (prev && prev.version === 3 && prev.districtId === next.districtId) {
			const set = diffSnapshots(prev, next);
			if (set) {
				this.activity = [set, ...this.activity].slice(0, MAX_ACTIVITY);
				this.announce(set);
			}
		}
		write('session', K.snap, next);
		if (this.remember) this.persistRemembered(next);
		this.snapshot = next;
		this.whatIf = {};
		this.period = latestPeriod(next);
	}

	private persistRemembered(snapshot: Snapshot | null = this.snapshot) {
		if (snapshot) write('local', K.last, snapshot);
		write('local', K.activity, this.activity);
	}

	async sync(creds?: Credentials): Promise<void> {
		const c = creds ?? this.#creds;
		if (!c) throw new Error('Sign in again to refresh.');
		const wait = this.#lastRun + MIN_GAP_MS - Date.now();
		if (wait > 0) {
			// too soon, queue one for when the gap is over instead of dropping the click
			this.#queued ??= setTimeout(() => {
				this.#queued = null;
				this.sync().catch(() => {});
			}, wait);
			return;
		}
		this.#lastRun = Date.now();
		this.syncing = true;
		try {
			const r = await runSync(c);
			this.apply(r.snapshot);
			this.lastChecked = new Date().toISOString();
			this.syncError = '';
		} finally {
			this.syncing = false;
		}
	}

	holdCredentials(creds: Credentials, autoCheck: boolean) {
		this.#creds = creds;
		this.hasCredentials = true;
		this.setAutoCheck(autoCheck);
	}

	setAutoCheck(on: boolean) {
		this.autoCheck = on && this.hasCredentials;
		if (this.#timer) clearInterval(this.#timer);
		this.#timer = null;
		if (!this.autoCheck) return;
		this.#timer = setInterval(() => {
			if (this.syncing) return;
			this.sync().catch((e) => {
				this.syncError = e instanceof Error ? e.message : 'Auto-check failed.';
				// bad password won't fix itself, stop instead of hammering the school's login
				if (/username or password/i.test(this.syncError)) this.forgetCredentials();
			});
		}, 15 * 60 * 1000);
		document.addEventListener('visibilitychange', () => {
			if (!document.hidden && this.autoCheck && !this.syncing) this.sync().catch(() => {});
		});
	}

	forgetCredentials() {
		this.#creds = null;
		this.hasCredentials = false;
		this.setAutoCheck(false);
	}

	setRemember(on: boolean) {
		this.remember = on;
		if (on) {
			write('local', K.remember, '1');
			this.persistRemembered();
		} else {
			drop('local', K.remember, K.last, K.activity);
		}
	}

	async setDesktopAlerts(on: boolean): Promise<void> {
		if (on && typeof Notification !== 'undefined') {
			const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
			on = perm === 'granted';
		} else if (on) {
			on = false;
		}
		this.desktopAlerts = on;
		write('local', K.desktop, on ? '1' : '0');
	}

	markSeen() {
		const latest = this.activity[0]?.at ?? '';
		if (latest && latest > this.seenAt) {
			this.seenAt = latest;
			write('local', K.seen, latest);
		}
	}

	dismissToast() {
		this.toast = null;
	}

	#wi(courseId: string, period: string): WhatIf<SnapshotAssignment> {
		const course = (this.whatIf[courseId] ??= {});
		const wi = (course[period] ??= { edits: {}, deleted: [], added: [] });
		return wi as WhatIf<SnapshotAssignment>;
	}

	editScore(courseId: string, period: string, id: string, field: 'earned' | 'possible', val: number | null) {
		const orig = this.snapshot?.courses.find((c) => c.id === courseId)?.periods[period]?.assignments.find((a) => a.id === id);
		if (orig?.noCount) return;
		const wi = this.#wi(courseId, period);
		wi.edits = { ...wi.edits, [id]: { ...wi.edits[id], [field]: val } };
	}

	revertEdit(courseId: string, period: string, id: string) {
		const wi = this.#wi(courseId, period);
		const { [id]: _drop, ...rest } = wi.edits;
		wi.edits = rest;
		wi.deleted = wi.deleted.filter((d) => d !== id);
	}

	toggleDelete(courseId: string, period: string, id: string) {
		const wi = this.#wi(courseId, period);
		wi.deleted = wi.deleted.includes(id) ? wi.deleted.filter((d) => d !== id) : [...wi.deleted, id];
	}

	addHypothetical(courseId: string, period: string, item: Omit<SnapshotAssignment, 'id'>) {
		const wi = this.#wi(courseId, period);
		wi.added = [...wi.added, { ...item, id: `wi-${crypto.randomUUID()}` }];
	}

	removeHypothetical(courseId: string, period: string, id: string) {
		const wi = this.#wi(courseId, period);
		wi.added = wi.added.filter((a) => a.id !== id);
	}

	resetWhatIf(courseId: string) {
		delete this.whatIf[courseId];
	}

	hasWhatIf(courseId: string): boolean {
		const w = this.whatIf[courseId];
		return !!w && Object.values(w).some((p) => p && (Object.keys(p.edits ?? {}).length || p.deleted?.length || p.added?.length));
	}
}

export const app = new AppState();
