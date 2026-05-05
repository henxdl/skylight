import { json } from '@sveltejs/kit';
import { HttpFail, api, enforce, readJson, requireSession, str } from '$lib/server/api';

// has to actually log in as the same student the account was made for
export const POST = api(async (event) => {
	const ctx = requireSession(event);
	await enforce(event, `acct:${event.getClientAddress()}`, 10, 900);
	const b = await readJson<{ username: string; password: string }>(event);
	const username = str(b.username).trim();
	const password = str(b.password);
	if (!username || !password) throw new HttpFail(400, 'Enter your Skyward username and password.');
	await event.locals.services.accounts.updateSkyward(ctx, { username, password });
	return json({ ok: true });
});
