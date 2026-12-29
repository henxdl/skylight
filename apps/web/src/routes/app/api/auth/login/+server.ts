// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { api, clientIp, enforce, isKnownDevice, publicUser, readJson, record, setKnownDevice, setSessionCookie, sha256Hex, str, userFlags } from '$lib/server/api';

export const POST = api(async (event) => {
	const b = await readJson<{ username: string; password: string; probe: boolean }>(event);
	const username = str(b.username).trim().toLowerCase();
	const { accounts } = event.locals.services;
	const ip = clientIp(event);
	// per-username and per-ip: stops both guessing one account and spraying many
	const userKey = await sha256Hex(username);
	await enforce(event, `login:user:${userKey}:${ip}`, 8, 900);
	// a device that signed in before skips the global counter, so strangers can't lock its owner out
	if (!(await isKnownDevice(event, username))) await enforce(event, `login:user-all:${userKey}`, 40, 900);
	// signup tries pisd logins here first and a classroom shares one ip, but only names with no account get the high cap
	const probe = b.probe === true && !(await accounts.hasUsername(username));
	await enforce(event, probe ? `login:probe:ip:${ip}` : `login:ip:${ip}`, probe ? 300 : 30, 900);

	const issued = await accounts.login({ username, password: str(b.password) });
	setSessionCookie(event, issued.cookie, issued.maxAge);
	await setKnownDevice(event, issued.user.email);
	record(event, async (a) => {
		await a.count('signin', 'account');
		await a.seen('student', issued.user.skywardHash);
	});
	return json({ user: publicUser(issued.user, await userFlags(event, issued.user.id)) });
});
