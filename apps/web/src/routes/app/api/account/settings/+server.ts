import { json } from '@sveltejs/kit';
import { api, enforce, requireSession, readJson } from '$lib/server/api';

// only known fields get merged in, no free-form blob from the client
export const POST = api(async (event) => {
	const ctx = requireSession(event);
	await enforce(event, `settings:${event.getClientAddress()}`, 30, 900);
	const b = await readJson<{ autoCheck: unknown }>(event);
	const current = await event.locals.services.accounts.getSettings(ctx);
	const next = { ...current };
	if (typeof b.autoCheck === 'boolean') next.autoCheck = b.autoCheck;
	await event.locals.services.accounts.putSettings(ctx, next);
	return json({ settings: next });
});
