// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { api, publicUser, record, userFlags } from '$lib/server/api';

export const GET = api(async (event) => {
	const s = event.locals.session;
	const { accounts } = event.locals.services;
	const dnt = event.request.headers.get('dnt') === '1';
	const gpc = event.request.headers.get('sec-gpc') === '1';
	// these browsers send nothing else, so this bare tally is all that's kept for them
	if (dnt || gpc) record(event, (a) => a.count('privacy-signal', dnt && gpc ? 'both' : dnt ? 'dnt' : 'gpc'));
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
