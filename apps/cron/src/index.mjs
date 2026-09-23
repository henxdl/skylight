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

// free plan allows 50 subrequests per run, oldest-synced first so the rest catch up
const MAX_PER_RUN = 45;

// stamp not a boolean so a killed run (finally never runs) can't leave the lock stuck
let runningSince = 0;
const STALE_LOCK_MS = 300_000;

async function run(env) {
	if (!env.CRON_SECRET || !env.TARGET_URL) return { skipped: 'not configured' };
	if (runningSince && Date.now() - runningSince < STALE_LOCK_MS) {
		return { skipped: 'already running' };
	}
	runningSince = Date.now();
	try {
		const { users: all } = await call(env, { list: true });
		const users = all.slice(0, MAX_PER_RUN);
		const summary = { users: users.length, synced: 0, changed: 0, pushed: 0, failed: 0 };
		// sequential on purpose, skyward doesn't like being hammered
		for (const userId of users) {
			try {
				const r = await call(env, { userId });
				for (const k of ['synced', 'changed', 'pushed', 'failed']) summary[k] += r[k] ?? 0;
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
	async scheduled(_event, env, ctx) {
		// log failures, otherwise a bad run just vanishes
		ctx.waitUntil(
			run(env)
				.then((s) => console.log('cron', JSON.stringify(s)))
				.catch((e) => console.error('cron failed', `${e?.name}: ${e?.message}`.slice(0, 300)))
		);
	},

	async fetch(request, env) {
		if (request.method !== 'POST' || request.headers.get('authorization') !== `Bearer ${env.CRON_SECRET}`) {
			return new Response('Not found', { status: 404 });
		}
		try {
			return Response.json(await run(env));
		} catch (e) {
			return Response.json({ error: String(e instanceof Error ? e.message : e) }, { status: 502 });
		}
	}
};
