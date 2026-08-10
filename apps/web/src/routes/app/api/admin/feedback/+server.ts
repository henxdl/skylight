import { json } from '@sveltejs/kit';
import { api, requireAdmin } from '$lib/server/api';

export const GET = api(async (event) => {
	requireAdmin(event);
	return json({ items: await event.locals.services.feedback.list() });
});
