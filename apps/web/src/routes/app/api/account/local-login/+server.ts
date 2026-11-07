// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { HttpFail, api, enforce, publicUser, readJson, requireSession, str } from '$lib/server/api';

// skylight password must equal the skyward one, and log in as the same student
export const POST = api(async (event) => {
	const ctx = requireSession(event);
	await enforce(event, `acct:${ctx.user.id}`, 10, 900);
	const b = await readJson<{ on: boolean; username: string; password: string }>(event);
	const username = str(b.username).trim();
	const password = str(b.password);
	if (!username || !password) throw new HttpFail(400, 'Enter your PISD username and password.');
	const { accounts } = event.locals.services;
	const on = b.on === true;
	await accounts.setLocalLogin(ctx, password, { username, password }, on);
	return json({ user: publicUser(ctx.user, { localLogin: on, noStore: await accounts.noStore(ctx.user.id) }) });
});
