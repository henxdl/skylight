// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { api, clearSessionCookie } from '$lib/server/api';

export const POST = api(async (event) => {
	if (event.locals.session) await event.locals.services.accounts.logout(event.locals.session);
	clearSessionCookie(event);
	return json({ ok: true });
});
