// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { api, enforce, readJson, requireSession, str } from '$lib/server/api';

// POST, not GET: the endpoint is a bearer-ish capability and query strings end up in logs
export const POST = api(async (event) => {
	const ctx = requireSession(event);
	await enforce(event, `pushdev:${ctx.user.id}`, 60, 900);
	const b = await readJson<{ endpoint: string }>(event);
	const r = await event.locals.services.accounts.pushDevices(ctx, str(b.endpoint, 2048) || null);
	return json({ thisDevice: r.thisDevice, others: r.others });
});
