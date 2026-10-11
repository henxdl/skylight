import { json } from '@sveltejs/kit';
import type { FeedbackSender } from '@skylight/core';
import { api, clientIp, enforce, fromService, readJson } from '$lib/server/api';
import { requireGuest } from '$lib/server/guest';

export const POST = api(async (event) => {
	const ctx = event.locals.session;
	let sender: FeedbackSender;
	if (ctx) sender = { userId: ctx.user.id };
	else {
		await enforce(event, `feedback:seen:ip:${clientIp(event)}`, 60, 3600);
		const b = await readJson<{ guestToken: string }>(event);
		sender = { guestName: await requireGuest(event, b.guestToken) };
	}
	try {
		await event.locals.services.feedback.markSeen(sender, event.params.id ?? '');
	} catch (e) {
		throw fromService(e);
	}
	return json({ ok: true });
});
