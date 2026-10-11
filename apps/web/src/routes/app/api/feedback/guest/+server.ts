import { json } from '@sveltejs/kit';
import { api, clientIp, enforce, readJson } from '$lib/server/api';
import { guestKey, requireGuest } from '$lib/server/guest';

// a guest's replies, the token rides in the body so it stays out of urls and logs
export const POST = api(async (event) => {
	await enforce(event, `feedback:read:ip:${clientIp(event)}`, 60, 3600);
	const b = await readJson<{ guestToken: string }>(event);
	const name = await requireGuest(event, b.guestToken);
	await enforce(event, `feedback:guest:read:${await guestKey(event, name)}`, 30, 3600);
	return json({ replies: await event.locals.services.feedback.replies({ guestName: name }) });
});
