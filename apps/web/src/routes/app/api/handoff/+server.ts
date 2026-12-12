// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { api, enforce, requireSession, str } from '$lib/server/api';

export const POST = api(async (event) => {
	const ctx = requireSession(event);
	await enforce(event, `handoff:acct:${ctx.user.id}`, 20, 900);
	return json(await event.locals.services.accounts.createHandoff(ctx));
});

export const GET = api(async (event) => {
	const ctx = requireSession(event);
	await enforce(event, `handoff:poll:${ctx.user.id}`, 300, 900);
	const state = await event.locals.services.accounts.handoffState(
		ctx,
		str(event.url.searchParams.get('id'), 64)
	);
	return json({ state });
});
