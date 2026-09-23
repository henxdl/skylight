import { json } from '@sveltejs/kit';
import { api, fromService, readJson, requireAdmin } from '$lib/server/api';

export const POST = api(async (event) => {
	requireAdmin(event);
	const b = await readJson<{ reply: unknown }>(event);
	try {
		await event.locals.services.feedback.reply(event.params.id ?? '', b.reply);
	} catch (e) {
		throw fromService(e);
	}
	return json({ ok: true });
});
