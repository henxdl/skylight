// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { api, publicUser, userFlags } from '$lib/server/api';

export const GET = api(async (event) => {
	const s = event.locals.session;
	const { accounts } = event.locals.services;
	return json({
		user: s ? publicUser(s.user, await userFlags(event, s.user.id)) : null,
		features: {
			backgroundSync: accounts.backgroundSyncAvailable,
			pushPublicKey: accounts.pushPublicKey,
			ai: !!event.locals.services.ai,
			admin: !!s && event.locals.services.isAdmin(s.user.email)
		},
		pushDevices: s && s.user.tier === 2 ? await accounts.pushSubscriptionCount(s) : 0,
		settings: s ? await accounts.getSettings(s) : null
	});
});
