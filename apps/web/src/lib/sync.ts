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
		body: JSON.stringify({ ...source, ...('useStored' in source || !prev ? {} : { previous: prev }), ...(resume ? { resume } : {}) })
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

export function describeProgress(p: SyncProgress): string {
	switch (p.stage) {
		case 'auth': return 'Signing in to Skyward…';
		case 'grid': return 'Loading your courses…';
		case 'attendance': return 'Reading attendance…';
		case 'history': return 'Reading academic history…';
		case 'more': return `Loading the rest of your grades (part ${p.run} of ${p.of})…`;
		default:
			return p.total && p.done < p.total
				? `Reading ${p.label.toLowerCase()} (${p.done + 1} of ${p.total})`
				: 'Finishing up…';
	}
}

export function progressFraction(p: SyncProgress): number {
	switch (p.stage) {
		case 'auth': return 0.06;
		case 'grid': return 0.22;
		case 'attendance': return 0.3;
		case 'history': return 0.42;
		case 'more': return 0.1;
		default: return 0.42 + 0.55 * (p.total ? p.done / p.total : 1);
	}
}
