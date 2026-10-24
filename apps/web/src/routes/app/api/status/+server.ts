// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { json, type RequestHandler } from '@sveltejs/kit';
import { dev } from '$app/environment';
import { siteNotice } from '$lib/server/api';
import { checkHealth, outageLine, type ProbeDb } from '$lib/server/health';

export const GET: RequestHandler = async (event) => {
	const pe = (event.platform as { env?: { DB?: ProbeDb } } | undefined)?.env;
	const o = await checkHealth(dev ? null : (pe?.DB ?? null), Date.now());
	const notice = siteNotice(event);
	return json({
		ok: !o,
		...(o ? { error: outageLine(o), reason: o.reason, retryAt: o.retryAt } : {}),
		...(notice ? { notice } : {})
	});
};
