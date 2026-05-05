import { json } from '@sveltejs/kit';
import { api, clearSessionCookie, enforce, readJson, requireSession, str } from '$lib/server/api';

export const POST = api(async (event) => {
	const ctx = requireSession(event);
	await enforce(event, `acct:${event.getClientAddress()}`, 10, 900);
	const b = await readJson<{ password: string }>(event);
	await event.locals.services.accounts.deleteAccount(ctx, str(b.password));
	clearSessionCookie(event);
	return json({ ok: true });
});
