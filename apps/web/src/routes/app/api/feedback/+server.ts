import { json } from '@sveltejs/kit';
import { FEEDBACK_IMAGE_MAX_BYTES, FEEDBACK_MAX_IMAGES, FEEDBACK_MAX_LENGTH } from '@skylight/core';
import { api, clientIp, enforce, fromService, HttpFail, readJson, record, requireSession } from '$lib/server/api';

// images ride along as base64 (4/3 of the bytes) plus the message, anything bigger is refused before parsing
const MAX_BODY = Math.ceil((FEEDBACK_IMAGE_MAX_BYTES * FEEDBACK_MAX_IMAGES * 4) / 3) + FEEDBACK_MAX_LENGTH * 4 + 4096;

export const POST = api(async (event) => {
	const ctx = requireSession(event);
	await enforce(event, `feedback:ip:${clientIp(event)}`, 20, 3600);
	// a body with no length can't be checked up front, so it's refused too
	const len = Number(event.request.headers.get('content-length'));
	if (!Number.isFinite(len) || len <= 0 || len > MAX_BODY) throw new HttpFail(413, 'That is too large to send.');
	const b = await readJson<Record<string, unknown>>(event, MAX_BODY);
	await enforce(event, `feedback:user:${ctx.user.id}`, 5, 3600);
	// images cost storage, so they get their own tighter cap
	if (Array.isArray(b.images) && b.images.length > 0) await enforce(event, `feedback:img:ip:${clientIp(event)}`, 6, 3600);
	try {
		await event.locals.services.feedback.submit(b, ctx.user.id);
	} catch (e) {
		throw fromService(e);
	}
	record(event, (a) => a.count('feedback', 'sent'));
	return json({ ok: true });
});

// replies to this user's feedback, seen and unseen; the popup shows the unseen ones
export const GET = api(async (event) => {
	const ctx = requireSession(event);
	return json({ replies: await event.locals.services.feedback.replies(ctx.user.id) });
});
