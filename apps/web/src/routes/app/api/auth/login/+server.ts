import { json } from '@sveltejs/kit';
import { api, clientIp, enforce, publicUser, readJson, record, setSessionCookie, str } from '$lib/server/api';

export const POST = api(async (event) => {
	const b = await readJson<{ username: string; password: string }>(event);
	const username = str(b.username).trim().toLowerCase();
	// per-username and per-ip: stops both guessing one account and spraying many
	await enforce(event, `login:user:${username}`, 8, 900);
	await enforce(event, `login:ip:${clientIp(event)}`, 30, 900);

	const issued = await event.locals.services.accounts.login({ username, password: str(b.password) });
	setSessionCookie(event, issued.cookie, issued.maxAge);
	record(event, async (a) => {
		await a.count('signin', 'account');
		await a.seen('student', issued.user.skywardHash);
	});
	return json({ user: publicUser(issued.user) });
});
