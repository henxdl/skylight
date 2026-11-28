// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { cohortKind } from '@skylight/core';
import { api, isMobile, record, requireSession } from '$lib/server/api';

export const GET = api(async (event) => {
	const ctx = requireSession(event);
	const vault = await event.locals.services.accounts.vault(ctx);
	const mobile = isMobile(event);
	// counts as opened even when nothing needed syncing
	record(event, async (a) => {
		await a.count('open');
		await a.seen('student', ctx.user.skywardHash);
		if (mobile) await a.seen('mobile', ctx.user.skywardHash);
		const cohort = cohortKind(ctx.user.createdAt, Date.now());
		if (cohort) await a.seenIn('week', cohort, ctx.user.skywardHash);
	});
	return json({ snapshot: await vault.loadSnapshot(), activity: await vault.loadActivity() });
});
