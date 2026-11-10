// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { guestName, loginName } from '@skylight/core';
import {
	HttpFail,
	api,
	clientIp,
	enforce,
	publicUser,
	readJson,
	record,
	setSessionCookie,
	str,
	userFlags
} from '$lib/server/api';

const FRESH_MS = 86_400_000;

export const POST = api(async (event) => {
	const b = await readJson<{
		guestToken: string;
		skyward: { username: string; password: string };
		localLogin: boolean;
		password: string;
	}>(event);
	await enforce(event, `signup:ip:${clientIp(event)}`, 5, 3600);

	const sk = (b.skyward ?? {}) as { username?: unknown; password?: unknown };
	const skyward = { username: str(sk.username).trim(), password: str(sk.password) };
	await enforce(
		event,
		`signup:skyward:${skyward.username.toLowerCase()}:${clientIp(event)}`,
		5,
		900
	);
	await enforce(event, `signup:skyward-all:${skyward.username.toLowerCase()}`, 25, 900);

	const { accounts, feedback } = event.locals.services;
	const name = await feedback.recentGuest(str(b.guestToken, 512), FRESH_MS, skyward.password);
	if (name !== null && name !== guestName(skyward.username))
		throw new HttpFail(400, 'That guest session belongs to a different Skyward login.');

	const issued = await accounts.signup(
		{
			username: loginName(skyward.username),
			password: str(b.password) || skyward.password,
			tier: 1,
			skyward
		},
		{ verified: name !== null, storeCredential: b.localLogin !== true }
	);
	setSessionCookie(event, issued.cookie, issued.maxAge);
	record(event, async (a) => {
		await a.count('signup');
		await a.count('convert');
		await a.seen('student', issued.user.skywardHash);
	});
	return json({ user: publicUser(issued.user, await userFlags(event, issued.user.id)) });
});
