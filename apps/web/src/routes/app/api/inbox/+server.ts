// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { CookieJar, DEFAULT_DISTRICT, HttpClient, fetchMessageList, withSession } from '@skylight/core';
import { api, readJson } from '$lib/server/api';
import { inboxRun, validId, type InboxAuthBody } from './session';

// a post because a browser-only login's password travels in the body
export const POST = api(async (event) => {
	const b = await readJson<InboxAuthBody & { after: string }>(event);
	const after = b.after == null ? null : validId(b.after);
	const r = await inboxRun(event, b, (creds, cp) => {
		const http = new HttpClient({ jar: new CookieJar() });
		return withSession(http, DEFAULT_DISTRICT, creds, cp, () => fetchMessageList(http, DEFAULT_DISTRICT, after));
	});
	return json({ ...r.value, resume: r.resume });
});
