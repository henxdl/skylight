// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { api, enforce, publicUser, readJson, requireSession, setSessionCookie, str, userFlags } from '$lib/server/api';

export const POST = api(async (event) => {
	const ctx = requireSession(event);
	await enforce(event, `acct:${ctx.user.id}`, 10, 900);
	const b = await readJson<{ oldPassword: string; newPassword: string }>(event);
	const issued = await event.locals.services.accounts.changePassword(ctx, str(b.oldPassword), str(b.newPassword));
	setSessionCookie(event, issued.cookie, issued.maxAge); // every old session was just revoked
	return json({ user: publicUser(issued.user, await userFlags(event, issued.user.id)) });
});
