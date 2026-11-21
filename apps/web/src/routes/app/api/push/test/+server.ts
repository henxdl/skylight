// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { explainPushFailure } from '@skylight/core';
import { HttpFail, api, enforce, requireSession } from '$lib/server/api';

export const POST = api(async (event) => {
	const ctx = requireSession(event);
	await enforce(event, `pushtest:${ctx.user.id}`, 5, 900);
	const r = await event.locals.services.accounts.pushTest(ctx);
	const fail = explainPushFailure(r);
	// a vendor push outage isn't our 5xx, 424 keeps it out of api-5xx
	if (fail) throw new HttpFail(fail.status >= 500 ? 424 : fail.status, fail.message);
	return json({ delivered: r.delivered });
});
