import { json } from '@sveltejs/kit';
import { HttpFail, api, enforce, requireSession } from '$lib/server/api';

export const POST = api(async (event) => {
	const ctx = requireSession(event);
	await enforce(event, `pushtest:${event.getClientAddress()}`, 5, 900);
	const delivered = await event.locals.services.accounts.pushTest(ctx);
	if (delivered === 0) throw new HttpFail(502, 'No device accepted the notification. Try turning push off and on again.');
	return json({ delivered });
});
