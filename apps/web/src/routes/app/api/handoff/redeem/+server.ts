// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import {
	api,
	clientIp,
	guard,
	HttpFail,
	publicUser,
	readJson,
	record,
	setSessionCookie,
	str,
	strike,
	userFlags
} from '$lib/server/api';

export const POST = api(async (event) => {
	// failures only, a classroom on one school ip all scanning at once is fine
	const key = `handoff:fail:ip:${clientIp(event)}`;
	await guard(event, key, 20, 900);
	const b = await readJson<{ id: string; key: string }>(event);
	const issued = await event.locals.services.accounts.redeemHandoff(str(b.id, 64), str(b.key, 64));
	if (!issued) {
		await strike(event, key, 20, 900);
		throw new HttpFail(
			400,
			'This code expired or was already used. Scan a new one on your computer.'
		);
	}
	setSessionCookie(event, issued.cookie, issued.maxAge);
	record(event, async (a) => {
		await a.count('phone', 'qr-redeemed');
	});
	return json({ ok: true, user: publicUser(issued.user, await userFlags(event, issued.user.id)) });
});
