// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { api, clearSessionCookie, enforce, readJson, requireSession, str } from '$lib/server/api';

export const POST = api(async (event) => {
	const ctx = requireSession(event);
	await enforce(event, `acct:${ctx.user.id}`, 10, 900);
	const b = await readJson<{ password: string }>(event);
	const { restore, until } = await event.locals.services.accounts.deleteAccount(ctx, str(b.password));
	clearSessionCookie(event);
	return json({ ok: true, restore, until });
});
