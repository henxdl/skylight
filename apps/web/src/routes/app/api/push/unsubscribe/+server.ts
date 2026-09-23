// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { api, readJson, requireSession, str } from '$lib/server/api';

export const POST = api(async (event) => {
	const ctx = requireSession(event);
	const b = await readJson<{ endpoint: string }>(event);
	await event.locals.services.accounts.removePush(ctx, str(b.endpoint, 2048));
	return json({ ok: true });
});
