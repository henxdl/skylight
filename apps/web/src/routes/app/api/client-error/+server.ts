// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { errorRoute, redact } from '@skylight/core';
import { api, clientIp, enforce, readJson, record, str } from '$lib/server/api';

const ROUTE = /^\/[\w\-/()[\]:.]{0,80}$/;
const NAME = /^[A-Za-z]{1,40}$/;

export const POST = api(async (event) => {
	// in-memory limiter, a page stuck in a loop would burn the kv write quota
	await enforce(event, `cerr:ip:${clientIp(event)}`, 10, 600, event.locals.services.localLimiter);
	const b = await readJson<{ route: string; name: string; message: string }>(event);
	const route = str(b.route, 80);
	const name = str(b.name, 40);
	const msg = redact(str(b.message, 300)).replace(/[^\x20-\x7e]/g, ' ');
	const label = `${NAME.test(name) ? name : 'Error'}: ${msg}`;
	console.error('client error', ROUTE.test(route) ? route : 'unknown', label.slice(0, 300));
	record(event, (a) => a.count('client-error', errorRoute(route)));
	return new Response(null, { status: 204 });
});
