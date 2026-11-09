// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import type { ChangeSet, Snapshot, SyncProgress } from '@skylight/core';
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

	const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
	let buf = '';
	let result: SyncResult | null = null;
	for (;;) {
		const { value, done } = await reader.read();
		if (done) break;
		buf += value;
		let nl: number;
		while ((nl = buf.indexOf('\n')) >= 0) {
			const line = buf.slice(0, nl);
			buf = buf.slice(nl + 1);
			if (!line.trim()) continue;
			const msg = JSON.parse(line);
			if (msg.type === 'progress') onProgress(msg as SyncProgress);
			else if (msg.type === 'done') {
				result = {
					snapshot: msg.snapshot as Snapshot,
					changes: (msg.changes as ChangeSet | null) ?? null,
					resume: typeof msg.resume === 'string' ? msg.resume : null
				};
				if (typeof msg.guestToken === 'string') writeGuestToken(msg.guestToken);
			}
			else if (msg.type === 'error') throw new Error(msg.message);
		}
	}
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

// spans all runs of one sync, the last run's outlook holds until the next reads the grid
export class SyncTally {
	fraction = 0;
	text = 'Signing in to Skyward…';
	#run = 1;
	#base = 0;
	#expect = 0;
	#last: SyncProgress | null = null;

	update(p: SyncProgress): void {
		this.#last = p;
		const done = this.#base + p.done;
		const total = Math.max(done, this.#base + p.total, p.planned ? 0 : this.#expect);
		this.fraction = Math.max(this.fraction, total ? done / total : 0);
		this.text = describeProgress(p, this.#run);
	}

	next(): void {
		const p = this.#last;
		if (p) {
			this.#expect = this.#base + p.total;
			this.#base += p.done;
		}
		this.#last = null;
		this.#run++;
		this.text = `Loading the rest of your grades (part ${this.#run})…`;
	}

	finish(): void {
		this.fraction = 1;
	}
}
