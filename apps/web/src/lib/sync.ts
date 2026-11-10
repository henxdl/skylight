// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { COLD_SYNC_COST, type ChangeSet, type Snapshot, type SyncProgress } from '@skylight/core';
import { writeGuestToken } from './guestToken';

export interface Credentials {
	username: string;
	password: string;
}

export interface SyncResult {
	snapshot: Snapshot;
	changes: ChangeSet | null;
	// server-sealed sign-in checkpoint, opaque here; handed back on the next run so it skips most of the login
	resume: string | null;
}

export async function readNdjson(res: Response, onMsg: (msg: Record<string, unknown>) => void): Promise<void> {
	if (!res.body) return;
	const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
	let buf = '';
	for (;;) {
		const { value, done } = await reader.read();
		if (done) break;
		buf += value;
		let nl: number;
		while ((nl = buf.indexOf('\n')) >= 0) {
			const line = buf.slice(0, nl);
			buf = buf.slice(nl + 1);
			if (line.trim()) onMsg(JSON.parse(line));
		}
	}
}

export async function runSync(
	source: Credentials | ({ useStored: true } & Partial<Credentials>),
	onProgress: (p: SyncProgress) => void = () => {},
	prev: Snapshot | null = null,
	resume: string | null = null
): Promise<SyncResult> {
	const res = await fetch('/app/api/sync', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ ...source, ...(prev ? { previous: prev } : {}), ...(resume ? { resume } : {}) })
	});
	if (!res.ok || !res.body) {
		// a 429 from the sync limits carries a readable reason, show that instead of the bare status
		const err = (await res.json().catch(() => null)) as { error?: unknown } | null;
		throw new Error(typeof err?.error === 'string' ? err.error : `Request failed (HTTP ${res.status}).`);
	}

	let result = null as SyncResult | null;
	await readNdjson(res, (msg) => {
		if (msg.type === 'progress') onProgress(msg as unknown as SyncProgress);
		else if (msg.type === 'done') {
			result = {
				snapshot: msg.snapshot as Snapshot,
				changes: (msg.changes as ChangeSet | null) ?? null,
				resume: typeof msg.resume === 'string' ? msg.resume : null
			};
			if (typeof msg.guestToken === 'string') writeGuestToken(msg.guestToken);
		}
		else if (msg.type === 'error') throw new Error(String(msg.message));
	});
	if (!result) throw new Error('The sync ended without any data. Please try again.');
	return result;
}

export function describeProgress(p: SyncProgress, run = 1): string {
	if (p.stage === 'course' && p.label && p.n != null && p.of != null) return `Reading ${p.label.toLowerCase()} (${p.n} of ${p.of})`;
	if (p.stage === 'finish' || p.stage === 'course') return 'Finishing up…';
	if (run > 1) return `Loading the rest of your grades (part ${run})…`;
	switch (p.stage) {
		case 'auth': return 'Signing in to Skyward…';
		case 'grid': return 'Loading your courses…';
		case 'attendance': return 'Reading attendance…';
		case 'history': return 'Reading academic history…';
	}
}

interface Pace {
	auth: number;
	other: number;
}

const PACE_KEY = 'skylight:sync-pace';
// until this browser has timed a sync: sso hops run a few times slower than grade reads
const DEFAULT_PACE: Pace = { auth: 600, other: 250 };
const SMOOTH = 0.3;
// a resumed sign-in is one quick skyward hit, says nothing about the sso chain
const MIN_AUTH = 6;
const MIN_OTHER = 3;

function readPace(): Pace | null {
	try {
		const v = JSON.parse(localStorage.getItem(PACE_KEY) ?? 'null') as Partial<Pace> | null;
		const ok = (n: unknown): n is number => typeof n === 'number' && n > 0 && n < 60_000;
		if (v && ok(v.auth) && ok(v.other)) return { auth: v.auth, other: v.other };
	} catch {
		/* blocked or unreadable, the defaults still give a sane bar */
	}
	return null;
}

function writePace(p: Pace): void {
	try {
		localStorage.setItem(PACE_KEY, JSON.stringify(p));
	} catch {
		/* blocked or full, the next sync just learns again */
	}
}

const blend = (old: number, ms: number, n: number, min: number, k: number): number =>
	n >= min ? Math.round(old + (ms / n - old) * k) : old;

interface Segment {
	auth: number;
	other: number;
	at: number;
	last: SyncProgress;
}

// spans every run of one sync, the last run's outlook holds until the next reads the grid
export class SyncTally {
	fraction = 0;
	text = 'Signing in to Skyward…';
	#stored = readPace();
	#pace = this.#stored ?? { ...DEFAULT_PACE };
	#run = 1;
	#base = 0;
	#expect = 0;
	#ahead = 0;
	#seg: Segment | null = null;
	#timed = { auth: 0, authN: 0, other: 0, otherN: 0 };

	update(p: SyncProgress): void {
		const now = performance.now();
		const s = this.#seg;
		if (!s) this.#seg = { auth: p.stage === 'auth' ? p.done : 0, other: p.stage === 'auth' ? 0 : p.done, at: now, last: p };
		else {
			const n = Math.max(0, p.done - s.last.done);
			// a stage change with no request yet keeps the clock running into the next request
			if (n > 0) {
				const k = p.stage === 'auth' ? 'auth' : 'other';
				s[k] += n;
				this.#timed[k] += now - s.at;
				this.#timed[k === 'auth' ? 'authN' : 'otherN'] += n;
				s.at = now;
			}
			s.last = p;
		}
		const { done, total } = this.#weigh(this.#seg!);
		const all = Math.max(done, total + this.#ahead, p.planned ? 0 : this.#expect);
		this.fraction = Math.max(this.fraction, all ? Math.min(0.99, done / all) : 0);
		this.text = describeProgress(p, this.#run);
	}

	lead(): void {
		this.#ahead = COLD_SYNC_COST.auth * this.#pace.auth + COLD_SYNC_COST.rest * this.#pace.other;
	}

	handoff(): void {
		this.#close();
		this.text = 'Signing in to Skyward…';
	}

	next(): void {
		this.#close();
		this.#run++;
		this.text = `Loading the rest of your grades (part ${this.#run})…`;
	}

	finish(): void {
		this.fraction = 1;
		const t = this.#timed;
		const k = this.#stored ? SMOOTH : 1;
		const p = { auth: blend(this.#pace.auth, t.auth, t.authN, MIN_AUTH, k), other: blend(this.#pace.other, t.other, t.otherN, MIN_OTHER, k) };
		if (p.auth !== this.#pace.auth || p.other !== this.#pace.other) writePace(p);
	}

	#weigh(s: Segment): { done: number; total: number } {
		const { auth, other } = this.#pace;
		const done = this.#base + s.auth * auth + s.other * other;
		const left = Math.max(0, s.last.total - s.last.done);
		const leftAuth = s.last.stage === 'auth' ? Math.min(left, s.last.left) : 0;
		return { done, total: done + leftAuth * auth + (left - leftAuth) * other };
	}

	#close(): void {
		const s = this.#seg;
		if (s) {
			const { done, total } = this.#weigh(s);
			this.#expect = total + this.#ahead;
			this.#base = done;
		}
		this.#ahead = 0;
		this.#seg = null;
	}
}
