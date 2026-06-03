import { json } from '@sveltejs/kit';
import { api, publicUser } from '$lib/server/api';

export const GET = api(async (event) => {
	const s = event.locals.session;
	const { accounts } = event.locals.services;
	return json({
		user: s ? publicUser(s.user) : null,
		features: {
			backgroundSync: accounts.backgroundSyncAvailable,
			pushPublicKey: accounts.pushPublicKey
		},
		settings: s ? await accounts.getSettings(s) : null
	});
});
