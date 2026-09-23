import { json } from '@sveltejs/kit';
import { api, clientIp, enforce, fromService, readJson } from '$lib/server/api';

// guests have no account, so the per-IP cap is the one that always applies, guest feedback is stored without one
export const POST = api(async (event) => {
	await enforce(event, `feedback:ip:${clientIp(event)}`, 20, 3600);
	const ctx = event.locals.session;
	if (ctx) await enforce(event, `feedback:user:${ctx.user.id}`, 5, 3600);
	const b = await readJson<Record<string, unknown>>(event);
	try {
		await event.locals.services.feedback.submit(b, { userId: ctx?.user.id ?? null });
	} catch (e) {
		throw fromService(e);
	}
	return json({ ok: true });
});

// replies from the team to this user's feedback, seen and unseen; the popup shows the unseen ones, activity lists all
export const GET = api(async (event) => {
	const ctx = event.locals.session;
	if (!ctx) return json({ replies: [] });
	return json({ replies: await event.locals.services.feedback.replies(ctx.user.id) });
});
