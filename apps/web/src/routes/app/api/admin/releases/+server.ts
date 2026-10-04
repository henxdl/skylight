import { json } from '@sveltejs/kit';
import { ReleaseInvalidError } from '@skylight/core';
import { api, enforce, HttpFail, readJson, requireAdmin } from '$lib/server/api';

export const GET = api(async (event) => {
	requireAdmin(event);
	return json(await event.locals.services.releases.admin());
});

export const POST = api(async (event) => {
	const ctx = requireAdmin(event);
	await enforce(event, `admin:release:${ctx.user.id}`, 20, 3600);
	const b = await readJson<{ title: unknown; body: unknown }>(event);
	try {
		return json({ release: await event.locals.services.releases.publish(b) });
	} catch (e) {
		throw e instanceof ReleaseInvalidError ? new HttpFail(400, e.message) : e;
	}
});
