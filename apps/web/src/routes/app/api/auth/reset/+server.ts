// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { api, clientIp, enforce, publicUser, readJson, setKnownDevice, setSessionCookie, skywardKey, str, userFlags } from '$lib/server/api';

// a working skyward login is the identity proof, no email involved
export const POST = api(async (event) => {
	const b = await readJson<{ skyward: { username: string; password: string }; newPassword: string }>(event);
	const sk = (b.skyward ?? {}) as { username?: unknown; password?: unknown };
	const skyward = { username: str(sk.username).trim(), password: str(sk.password) };

	const u = await skywardKey(skyward.username);
	await enforce(event, `reset:ip:${clientIp(event)}`, 6, 900);
	await enforce(event, `reset:skyward:${u}:${clientIp(event)}`, 4, 900);
	await enforce(event, `reset:skyward-all:${u}`, 20, 900);

	const issued = await event.locals.services.accounts.resetPassword({ skyward, newPassword: str(b.newPassword) });
	setSessionCookie(event, issued.cookie, issued.maxAge);
	await setKnownDevice(event, issued.user.email);
	return json({ user: publicUser(issued.user, await userFlags(event, issued.user.id)) });
});
