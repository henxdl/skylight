import { json } from '@sveltejs/kit';
import { api, enforce, record, requireSession } from '$lib/server/api';

export const POST = api(async (event) => {
	const ctx = requireSession(event);
	await enforce(event, `release:seen:${ctx.user.id}`, 20, 3600);
	await event.locals.services.releases.markSeen(ctx.user.id);
	record(event, (a) => a.count('release', 'seen'));
	return json({ ok: true });
});
