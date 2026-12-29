// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import type { Tier } from '@skylight/ports';
import { api, clientIp, enforce, guardSignup, publicUser, readJson, record, setKnownDevice, setSessionCookie, str, strikeSignup } from '$lib/server/api';

export const POST = api(async (event) => {
	const b = await readJson<{ username?: string; password: string; tier: number; skyward: { username: string; password: string }; proof: string }>(event);
	const tier = b.tier === 2 ? (2 as Tier) : (1 as Tier);
	const sk = (b.skyward ?? {}) as { username?: unknown; password?: unknown };
	const skyward = { username: str(sk.username).trim(), password: str(sk.password) };
	const { accounts } = event.locals.services;

	// a proof already paid the skyward limits in /verify
	const verified = await accounts.checkProof(str(b.proof, 1024), skyward);
	if (!verified) {
		await enforce(event, `signup:ip:${clientIp(event)}`, 200, 3600);
		await guardSignup(event, skyward.username);
	}

	const issued = await accounts
		.signup(
			{
				username: str(b.username).trim() || skyward.username,
				password: str(b.password),
				tier,
				skyward
			},
			{ verified }
		)
		.catch(async (e: unknown) => {
			await strikeSignup(event, skyward.username, e);
			throw e;
		});
	setSessionCookie(event, issued.cookie, issued.maxAge);
	await setKnownDevice(event, issued.user.email);
	record(event, async (a) => {
		await a.count('signup');
		await a.seen('student', issued.user.skywardHash);
	});
	return json({ user: publicUser(issued.user, { localLogin: false, noStore: false }) });
});
