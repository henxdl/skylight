// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { api, enforce, publicUser, readJson, requireSession, str } from '$lib/server/api';

export const POST = api(async (event) => {
	const ctx = requireSession(event);
	await enforce(event, `acct:${ctx.user.id}`, 10, 900);
	const b = await readJson<{ username: string; password: string }>(event);
	const user = await event.locals.services.accounts.changeUsername(ctx, str(b.password), str(b.username, 64));
	return json({ user: publicUser(user, await event.locals.services.accounts.localLogin(user.id)) });
});
