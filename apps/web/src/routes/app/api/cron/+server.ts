// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { listBackgroundUserIds, rollupDue, runBackgroundSync } from '@skylight/core';
import { clockAt, countBucket, msBucket, type Analytics, type BackgroundSummary } from '@skylight/core';
import { HttpFail, api, errName, record } from '$lib/server/api';

// constant-time compare against the shared secret from the scheduler
export const POST = api(async (event) => {
	const { cronSecret, accounts, subrequestBudget } = event.locals.services;
	const hdr = event.request.headers.get('authorization') ?? '';
	if (!cronSecret || !ctEq(hdr, `Bearer ${cronSecret}`)) throw new HttpFail(401, 'Unauthorized.');

	let b: { list?: unknown; userId?: unknown; of?: unknown; slots?: unknown } = {};
	try {
		const p = await event.request.json();
		if (p && typeof p === 'object') b = p as typeof b;
	} catch {
		/* missing or malformed body falls back to defaults */
	}
	// once a minute, not per user call; deleted accounts get wiped here once their restore window ends
	if (typeof b.userId !== 'string') await accounts.purgeDeleted().catch((e) => console.error('purge', errName(e)));
	const budget = subrequestBudget === undefined ? {} : { budget: subrequestBudget };

	// minute ticks ask for their own slots of the window; a bare { list: true } still lists everyone
	if (b.list === true && b.of !== undefined) {
		const of = b.of;
		const slots = Array.isArray(b.slots) ? (b.slots as unknown[]) : [];
		const ok = (n: unknown, max: number): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < max;
		if (!ok(of, 61) || of < 1 || !slots.length || slots.length > of || !slots.every((s) => ok(s, of))) {
			throw new HttpFail(400, 'Bad slots.');
		}
		record(event, async (a) => {
			await a.count('cron', 'run');
			if (rollupDue(slots as number[], of, Date.now())) await a.rollup();
		});
		return json({ users: inSlots(await accounts.listBackgroundUsersUnsorted(), of, new Set(slots)), of });
	}
	if (b.list === true) {
		record(event, (a) => a.rollup());
		return json({ users: await listBackgroundUserIds(accounts) });
	}
	if (typeof b.userId === 'string') {
		const userId = b.userId;
		const started = Date.now();
		const r = await runBackgroundSync(accounts, { only: [userId], limit: 1, ...budget });
		const took = Date.now() - started;
		record(event, (a) => noteRun(a, r, took, userId));
		return json(r);
	}
	return json(await runBackgroundSync(accounts, budget));
});

// per isolate, so an outage spread over isolates can count a minute twice
let downMinute = 0;

async function noteRun(a: Analytics, r: BackgroundSummary, took: number, userId: string): Promise<void> {
	const now = Date.now();
	if (r.synced) {
		await a.count('sync', 'background', r.synced);
		await a.count('sync-ms', `background:${msBucket('sync', took)}`);
	}
	if (r.grades) {
		const c = clockAt(now);
		await a.count('cron-grades', countBucket(r.grades));
		await a.count('grades-at', `${c.dow}:${c.hour}`, r.grades);
	}
	if (r.pushed) await a.count('push', 'delivered', r.pushed);
	for (const [kind, n] of Object.entries(r.errors ?? {})) await a.count('sync-fail', `background:${kind}:${clockAt(now).hour}`, n);
	if (!r.upstream) return;
	await a.count('sync-fail', `background:upstream:${clockAt(now).hour}`, r.upstream);
	await a.seenIn('day', 'outage', userId);
	const m = Math.floor(now / 60_000);
	if (m !== downMinute) {
		downMinute = m;
		await a.count('outage', 'minutes');
	}
}

// FNV-1a, stable across deploys and isolates
function hash(s: string): number {
	let h = 0x811c9dc5;
	for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
	return h >>> 0;
}

// slots by rank in hash order, not hash % of, so they stay even (ceil(n / of) each) even with a handful of users;
// a user joining or leaving moves others by one slot at most
function inSlots(users: readonly { id: string }[], of: number, want: ReadonlySet<number>): string[] {
	const rank = new Map<string, number>([...users].sort((x, y) => hash(x.id) - hash(y.id) || (x.id < y.id ? -1 : 1)).map((u, i) => [u.id, i] as const));
	return users
		.filter((u) => want.has(Math.floor((rank.get(u.id)! * of) / users.length)))
		.slice(0, 50)
		.map((u) => u.id);
}

function ctEq(a: string, b: string): boolean {
	let diff = a.length ^ b.length;
	for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
	return diff === 0;
}
