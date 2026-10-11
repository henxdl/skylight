import { json } from '@sveltejs/kit';
import { FEEDBACK_IMAGE_MAX_BYTES, FEEDBACK_MAX_IMAGES, FEEDBACK_MAX_LENGTH, type FeedbackSender } from '@skylight/core';
import { api, clientIp, enforce, fromService, HttpFail, readJson } from '$lib/server/api';
import { guestKey, requireGuest } from '$lib/server/guest';

// images ride along as base64 (4/3 of the bytes) plus the message, anything bigger is refused before parsing
const MAX_BODY = Math.ceil((FEEDBACK_IMAGE_MAX_BYTES * FEEDBACK_MAX_IMAGES * 4) / 3) + FEEDBACK_MAX_LENGTH * 4 + 4096;

// accounts are known by session, guests by the token from their last sync, so every entry has someone to reply to
export const POST = api(async (event) => {
	await enforce(event, `feedback:ip:${clientIp(event)}`, 20, 3600);
	// a body with no length can't be checked up front, so it's refused too
	const len = Number(event.request.headers.get('content-length'));
	if (!Number.isFinite(len) || len <= 0 || len > MAX_BODY) throw new HttpFail(413, 'That is too large to send.');
	const b = await readJson<Record<string, unknown>>(event);
	const ctx = event.locals.session;
	let sender: FeedbackSender;
	if (ctx) {
		await enforce(event, `feedback:user:${ctx.user.id}`, 5, 3600);
		sender = { userId: ctx.user.id };
	} else {
		const name = await requireGuest(event, b.guestToken);
		await enforce(event, `feedback:guest:${await guestKey(event, name)}`, 5, 3600);
		sender = { guestName: name };
	}
	// images cost storage, so they get their own tighter cap
	if (Array.isArray(b.images) && b.images.length > 0) await enforce(event, `feedback:img:ip:${clientIp(event)}`, 6, 3600);
	try {
		await event.locals.services.feedback.submit(b, sender);
	} catch (e) {
		throw fromService(e);
	}
	return json({ ok: true });
});

// my replies to this user's feedback, seen and unseen; the popup shows the unseen ones, activity lists all.
// guests use POST /app/api/feedback/guest instead, a GET can't carry their token without putting it in the url
export const GET = api(async (event) => {
	const ctx = event.locals.session;
	if (!ctx) return json({ replies: [] });
	return json({ replies: await event.locals.services.feedback.replies({ userId: ctx.user.id }) });
});
