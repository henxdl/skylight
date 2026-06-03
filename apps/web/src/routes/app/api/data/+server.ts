import { json } from '@sveltejs/kit';
import { api, record, requireSession } from '$lib/server/api';

export const GET = api(async (event) => {
	const ctx = requireSession(event);
	const vault = await event.locals.services.accounts.vault(ctx);
	// counts as opened even when nothing needed syncing
	record(event, async (a) => {
		await a.count('open');
		await a.seen('student', ctx.user.skywardHash);
	});
	return json({ snapshot: await vault.loadSnapshot(), activity: await vault.loadActivity() });
});
