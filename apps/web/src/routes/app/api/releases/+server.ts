import { json } from '@sveltejs/kit';
import { api, requireSession } from '$lib/server/api';

// the one release this user hasn't dismissed yet, or null
export const GET = api(async (event) => {
	const ctx = requireSession(event);
	return json({ release: await event.locals.services.releases.pending(ctx.user.id, ctx.user.createdAt) });
});
