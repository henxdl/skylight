// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { api, clientIp, enforce, publicUser, readJson, record, setSessionCookie, str } from '$lib/server/api';

async function sha256Hex(s: string): Promise<string> {
	const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
	return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const POST = api(async (event) => {
	const b = await readJson<{ username: string; password: string }>(event);
	const username = str(b.username).trim().toLowerCase();
	// per-username and per-ip: stops both guessing one account and spraying many
	const userKey = await sha256Hex(username);
	await enforce(event, `login:user:${userKey}:${clientIp(event)}`, 8, 900);
	await enforce(event, `login:user-all:${userKey}`, 40, 900);
	await enforce(event, `login:ip:${clientIp(event)}`, 30, 900);

	const issued = await event.locals.services.accounts.login({ username, password: str(b.password) });
	setSessionCookie(event, issued.cookie, issued.maxAge);
	record(event, async (a) => {
		await a.count('signin', 'account');
		await a.seen('student', issued.user.skywardHash);
	});
	return json({ user: publicUser(issued.user, await event.locals.services.accounts.localLogin(issued.user.id)) });
});
