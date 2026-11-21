// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// same-account workers.dev urls fail with error 1042, so this goes over the public url
async function call(env, body) {
	const target = env.APP ? env.APP : { fetch: (url, init) => fetch(url, init) };
	const res = await target.fetch(`${env.TARGET_URL}/app/api/cron`, {
		method: 'POST',
		headers: { authorization: `Bearer ${env.CRON_SECRET}`, 'content-type': 'application/json' },
		body: JSON.stringify(body)
	});
	if (!res.ok) {
		throw new Error(
			`cron call failed with HTTP ${res.status}: ${(await res.text()).slice(0, 120)}`
		);
	}
	return res.json();
}

// free plan allows 50 subrequests per run: one list call plus one call per user
const MAX_PER_RUN = 45;

// the trigger fires every minute, each user owns one minute of this window, so everyone syncs about every 15 min
const WINDOW = 15;
// consecutive users whose sign-in died upstream before the rest of the run is skipped
const BREAKER_TRIPS = 3;

// stamp not a boolean so a killed run (finally never runs) can't leave the lock stuck
let runningSince = 0;
const STALE_LOCK_MS = 300_000;

// slots this isolate skipped while its own run was going, picked up by its next run
const pending = new Set();

async function run(env, slots) {
	if (!env.CRON_SECRET || !env.TARGET_URL) return { skipped: 'not configured' };
	if (runningSince && Date.now() - runningSince < STALE_LOCK_MS) {
		for (const s of slots ?? []) pending.add(s);
		return { skipped: 'already running' };
	}
	runningSince = Date.now();
	const want = slots && [...new Set([...pending, ...slots])];
	pending.clear();
	try {
		let list;
		try {
			list = await call(env, want ? { list: true, of: WINDOW, slots: want } : { list: true });
		} catch (e) {
			for (const s of want ?? []) pending.add(s);
			throw e;
		}
		// an older app ignores slots and lists everyone, so only do its full pass on the quarter hour
		if (want && list.of !== WINDOW && !want.includes(0)) return { skipped: 'old app' };
		const users = list.users.slice(0, MAX_PER_RUN);
		const summary = { slots: want ?? 'all', users: users.length, synced: 0, changed: 0, pushed: 0, failed: 0 };
		// sequential on purpose, skyward doesn't like being hammered
		let down = 0;
		for (const userId of users) {
			// skyward or adfs is down for everyone, waiting out each user would only burn the run
			if (down >= BREAKER_TRIPS) {
				summary.skipped = (summary.skipped ?? 0) + 1;
				continue;
			}
			try {
				const r = await call(env, { userId });
				for (const k of ['synced', 'changed', 'pushed', 'failed']) summary[k] += r[k] ?? 0;
				down = r.upstream ? down + 1 : 0;
			} catch {
				summary.failed++;
			}
		}
		return summary;
	} finally {
		runningSince = 0;
	}
}

export default {
	async scheduled(event, env, ctx) {
		// scheduledTime, not now, so a late start still maps to its own minute
		const slot = Math.floor(event.scheduledTime / 60_000) % WINDOW;
		// log failures, otherwise a bad run just vanishes
		ctx.waitUntil(
			run(env, [slot])
				.then((s) => console.log('cron', JSON.stringify(s)))
				.catch((e) => console.error('cron failed', `${e?.name}: ${e?.message}`.slice(0, 300)))
		);
	},

	// manual trigger syncs everyone, oldest first, up to the cap
	async fetch(request, env) {
		if (request.method !== 'POST' || request.headers.get('authorization') !== `Bearer ${env.CRON_SECRET}`) {
			return new Response('Not found', { status: 404 });
		}
		try {
			return Response.json(await run(env, null));
		} catch (e) {
			return Response.json({ error: String(e instanceof Error ? e.message : e) }, { status: 502 });
		}
	}
};
