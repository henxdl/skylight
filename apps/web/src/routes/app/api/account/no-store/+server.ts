// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { api, enforce, publicUser, readJson, requireSession, str } from '$lib/server/api';

export const POST = api(async (event) => {
	const ctx = requireSession(event);
	await enforce(event, `acct:${ctx.user.id}`, 10, 900);
	const b = await readJson<{ on: boolean; password: string }>(event);
	const { accounts } = event.locals.services;
	const on = b.on === true;
	await accounts.setNoStore(ctx, str(b.password), on);
	return json({ user: publicUser(ctx.user, { localLogin: await accounts.localLogin(ctx.user.id), noStore: on }) });
});
