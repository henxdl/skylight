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
		this.period = latestPeriod(r.snapshot);
		write('session', K.snap, r.snapshot);
	}
}

export const app = new AppState();
