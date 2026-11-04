// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import type { Tier } from '@skylight/ports';
import { api, enforce, publicUser, readJson, requireSession, str } from '$lib/server/api';

export const POST = api(async (event) => {
	const ctx = requireSession(event);
	await enforce(event, `acct:${ctx.user.id}`, 10, 900);
	const b = await readJson<{ password: string; tier: number }>(event);
	const tier = b.tier === 1 || b.tier === 2 ? (b.tier as Tier) : null;
	if (!tier) return json({ error: 'Choose a storage option.' }, { status: 400 });

	const user = await event.locals.services.accounts.setTier(ctx, str(b.password), tier);
	return json({ user: publicUser(user, await event.locals.services.accounts.localLogin(user.id)) });
});
