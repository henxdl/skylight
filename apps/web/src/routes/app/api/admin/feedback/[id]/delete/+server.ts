import { json } from '@sveltejs/kit';
import { api, fromService, requireAdmin } from '$lib/server/api';

export const POST = api(async (event) => {
	requireAdmin(event);
	try {
		await event.locals.services.feedback.remove(event.params.id ?? '');
	} catch (e) {
		throw fromService(e);
	}
	return json({ ok: true });
});
