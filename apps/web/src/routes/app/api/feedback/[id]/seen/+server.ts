import { json } from '@sveltejs/kit';
import { api, fromService, requireSession } from '$lib/server/api';

export const POST = api(async (event) => {
	const ctx = requireSession(event);
	try {
		await event.locals.services.feedback.markSeen(ctx.user.id, event.params.id ?? '');
	} catch (e) {
		throw fromService(e);
	}
	return json({ ok: true });
});
