// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { api, clientIp, enforce, publicUser, readJson, record, setSessionCookie, str, userFlags } from '$lib/server/api';

async function sha256Hex(s: string): Promise<string> {
	const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
	return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const POST = api(async (event) => {
	const b = await readJson<{ username: string; password: string; probe: boolean }>(event);
	const username = str(b.username).trim().toLowerCase();
	// per-username and per-ip: stops both guessing one account and spraying many
	const userKey = await sha256Hex(username);
	await enforce(event, `login:user:${userKey}:${clientIp(event)}`, 8, 900);
	await enforce(event, `login:user-all:${userKey}`, 40, 900);
	// signup tries pisd logins as an existing account first, a classroom signing up shares one ip
	await enforce(event, b.probe ? `login:probe:ip:${clientIp(event)}` : `login:ip:${clientIp(event)}`, b.probe ? 300 : 30, 900);

	const issued = await event.locals.services.accounts.login({ username, password: str(b.password) });
	setSessionCookie(event, issued.cookie, issued.maxAge);
	record(event, async (a) => {
		await a.count('signin', 'account');
		await a.seen('student', issued.user.skywardHash);
	});
	return json({ user: publicUser(issued.user, await userFlags(event, issued.user.id)) });
});
