// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { listBackgroundUserIds, runBackgroundSync } from '@skylight/core';
import { HttpFail, api, record } from '$lib/server/api';

// constant-time compare against the shared secret from the scheduler
export const POST = api(async (event) => {
	const { cronSecret, accounts, subrequestBudget } = event.locals.services;
	const hdr = event.request.headers.get('authorization') ?? '';
	if (!cronSecret || !ctEq(hdr, `Bearer ${cronSecret}`)) throw new HttpFail(401, 'Unauthorized.');

	let b: { list?: unknown; userId?: unknown } = {};
	try {
		const p = await event.request.json();
		if (p && typeof p === 'object') b = p as typeof b;
	} catch {
		/* missing or malformed body falls back to defaults */
	}
	const budget = subrequestBudget === undefined ? {} : { budget: subrequestBudget };

	if (b.list === true) {
		record(event, (a) => a.rollup());
		return json({ users: await listBackgroundUserIds(accounts) });
	}
	if (typeof b.userId === 'string') {
		const r = await runBackgroundSync(accounts, { only: [b.userId], limit: 1, ...budget });
		if (r.synced) record(event, (a) => a.count('sync', 'background', r.synced));
		return json(r);
	}
	return json(await runBackgroundSync(accounts, budget));
});

function ctEq(a: string, b: string): boolean {
	let diff = a.length ^ b.length;
	for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
	return diff === 0;
}
