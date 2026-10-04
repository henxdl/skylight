import { json } from '@sveltejs/kit';
import { api, enforce, requireSession } from '$lib/server/api';

export const POST = api(async (event) => {
	const ctx = requireSession(event);
	await enforce(event, `release:seen:${ctx.user.id}`, 20, 3600);
	await event.locals.services.releases.markSeen(ctx.user.id);
	return json({ ok: true });
});
