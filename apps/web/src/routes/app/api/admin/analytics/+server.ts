// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { HttpFail, api, requireSession } from '$lib/server/api';

// 404 not 403, don't leak that this exists to non-admins
export const GET = api(async (event) => {
	const ctx = requireSession(event);
	const { accounts, analytics, isAdmin } = event.locals.services;
	if (!isAdmin(ctx.user.email)) throw new HttpFail(404, 'Not found.');
	const q = event.url.searchParams.get('days');
	const days = q === '0' ? 0 : Math.min(90, Math.max(7, Number(q) || 30));
	return json({
		...(await analytics.report(days)),
		background: await accounts.backgroundCounts(),
		themes: await accounts.themeCounts()
	});
});
