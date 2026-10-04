import { json } from '@sveltejs/kit';
import { ReleaseInvalidError } from '@skylight/core';
import { api, HttpFail, requireAdmin } from '$lib/server/api';

// always the latest, so there is no id to pass
export const POST = api(async (event) => {
	requireAdmin(event);
	try {
		await event.locals.services.releases.removeLatest();
	} catch (e) {
		throw e instanceof ReleaseInvalidError ? new HttpFail(404, e.message) : e;
	}
	return json({ ok: true });
});
