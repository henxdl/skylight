// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { HttpFail, api, enforce, readJson, requireSession, str } from '$lib/server/api';

export const POST = api(async (event) => {
	const ctx = requireSession(event);
	await enforce(event, `pushrm:user:${ctx.user.id}`, 30, 900);
	const b = await readJson<{ id: string }>(event);
	const id = str(b.id, 64);
	if (!id) throw new HttpFail(400, 'Missing device.');
	const removed = await event.locals.services.accounts.removePushDevice(ctx, id);
	return json({ removed });
});
