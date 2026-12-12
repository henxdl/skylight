// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { api, clientIp, guard, HttpFail, publicUser, readJson, setSessionCookie, str, strike, userFlags } from '$lib/server/api';

export const POST = api(async (event) => {
	// failures only, a school shares one ip
	const key = `restore:fail:ip:${clientIp(event)}`;
	await guard(event, key, 20, 900);
	const b = await readJson<{ token: string }>(event);
	const issued = await event.locals.services.accounts.restore(str(b.token, 64));
	if (!issued) {
		await strike(event, key, 20, 900);
		throw new HttpFail(400, "This account can't be restored anymore.");
	}
	setSessionCookie(event, issued.cookie, issued.maxAge);
	return json({ user: publicUser(issued.user, await userFlags(event, issued.user.id)) });
});
