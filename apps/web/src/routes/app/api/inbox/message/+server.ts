// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { CookieJar, DEFAULT_DISTRICT, HttpClient, fetchMessage, withSession } from '@skylight/core';
import { api, readJson } from '$lib/server/api';
import { inboxRun, validId, type InboxAuthBody } from '../session';

// marks it read on skyward, so only a tap on a row may call this
export const POST = api(async (event) => {
	const b = await readJson<InboxAuthBody & { id: string }>(event);
	const id = validId(b.id);
	const r = await inboxRun(event, b, (creds, cp) => {
		const http = new HttpClient({ jar: new CookieJar() });
		return withSession(http, DEFAULT_DISTRICT, creds, cp, () => fetchMessage(http, DEFAULT_DISTRICT, id));
	});
	return json({ message: r.value, resume: r.resume });
});
