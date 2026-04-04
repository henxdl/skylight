import { diffSnapshots, type ChangeSet, type Snapshot, type SnapshotAssignment, type SyncProgress, type WhatIf } from '@skylight/core';
import { latestPeriod, selectablePeriods, type CourseWhatIf } from './derive';
import { describeProgress, progressFraction, runSync, type Credentials } from './sync';

// signed in: state lives server-side. guest: sessionStorage, localStorage only if "remember" is on
const K = {
	snap: 'skylight:snapshot',
	user: 'skylight:username'
} as const;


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

class AppState {
	snapshot = $state<Snapshot | null>(null);
	period = $state<string>('NW1');
	whatIf = $state<Record<string, CourseWhatIf>>({});
	ready = $state(false);

	load(): Promise<void> {
		const s = read<Snapshot>('session', K.snap);
		if (s && s.version === 3) {
			this.snapshot = s;
			this.period = latestPeriod(s);
		}
		this.ready = true;
		return Promise.resolve();
	}

	async sync(creds: Credentials): Promise<void> {
		const r = await runSync(creds);
		this.snapshot = r.snapshot;
		// edits belong to the old numbers
		this.whatIf = {};
		this.period = latestPeriod(r.snapshot);
		write('session', K.snap, r.snapshot);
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
