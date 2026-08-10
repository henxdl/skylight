import { json } from '@sveltejs/kit';
import { api, fromService, readJson, requireAdmin } from '$lib/server/api';

export const POST = api(async (event) => {
	requireAdmin(event);
	const b = await readJson<{ status: unknown }>(event);
	try {
		// an empty id can't match a row, so it comes back as not-found
		await event.locals.services.feedback.setStatus(event.params.id ?? '', b.status);
	} catch (e) {
		throw fromService(e);
	}
	return json({ ok: true });
});
