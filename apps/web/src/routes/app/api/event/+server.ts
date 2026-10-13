// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { parseTour } from '@skylight/core';
import { HttpFail, api, clientIp, enforce, readJson, record, str } from '$lib/server/api';

// only allow-listed labels get counted, nothing a visitor types ends up stored
const FEATURES = new Set([
	'whatif',
	'solver',
	'theme',
	'dopamine-on',
	'dopamine-off',
	'dopamine-minecraft',
	'dopamine-subway',
	'dopamine-sand',
	'dopamine-gta'
]);
const ROUTE = /^\/[\w\-/()[\].]{0,80}$/;
const BOT = /bot|crawl|spider|slurp|headless|preview|lighthouse|monitor/i;
const MAX_BATCH = 20;

interface Item {
	type: string;
	detail: string;
}

// a lone { type, detail } still works, for tabs opened before batching shipped
async function items(event: Parameters<typeof readJson>[0]): Promise<Item[]> {
	const b = await readJson<{ type: string; detail: string; events: unknown }>(event);
	const raw = Array.isArray(b.events) ? b.events : [b];
	if (raw.length === 0 || raw.length > MAX_BATCH) throw new HttpFail(400, 'Unknown event.');
	return raw.map((e) => {
		const o = (e && typeof e === 'object' ? e : {}) as Record<string, unknown>;
		return { type: str(o.type, 20), detail: str(o.detail, 100) };
	});
}

export const POST = api(async (event) => {
	// in-memory limiter, not kv - this fires every batch and kv writes count against a daily quota
	await enforce(event, `event:ip:${clientIp(event)}`, 60, 60, event.locals.services.localLimiter);
	const list = await items(event);
	for (const i of list) {
		const ok =
			(i.type === 'pageview' && ROUTE.test(i.detail)) ||
			(i.type === 'feature' && FEATURES.has(i.detail)) ||
			(i.type === 'tour' && parseTour(i.detail));
		if (!ok) throw new HttpFail(400, 'Unknown event.');
	}
	const agent = event.request.headers.get('user-agent') ?? '';
	if (BOT.test(agent)) return new Response(null, { status: 204 });

	const ip = clientIp(event);
	record(event, async (a) => {
		let visited = false;
		for (const i of list) {
			if (i.type === 'pageview') {
				await a.count('pageview', i.detail);
				visited = true;
			} else if (i.type === 'tour') {
				for (const t of parseTour(i.detail) ?? []) await a.count(t.event, t.detail, t.n);
			} else await a.count('feature', i.detail);
		}
		if (visited) await a.seen('visitor', `${ip}\u0000${agent}`);
	});
	return new Response(null, { status: 204 });
});
