// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { HttpFail, api, enforce, readJson, requireSession, str, record } from '$lib/server/api';

// allow-list, not a block-list: server posts here blind, so it can't be pointed anywhere else
const PUSH_SERVICES = ['fcm.googleapis.com', 'push.services.mozilla.com', 'push.apple.com', 'notify.windows.com'];

const allowed = (host: string) => PUSH_SERVICES.some((s) => host === s || host.endsWith(`.${s}`));

export const POST = api(async (event) => {
	const ctx = requireSession(event);
	await enforce(event, `push:${ctx.user.id}`, 20, 3600);
	const b = await readJson<{ endpoint: string; keys: { p256dh: string; auth: string } }>(event);
	const keys = (b.keys ?? {}) as { p256dh?: unknown; auth?: unknown };
	const endpoint = str(b.endpoint, 2048);
	const p256dh = str(keys.p256dh, 200);
	const auth = str(keys.auth, 100);

	let url: URL;
	try {
		url = new URL(endpoint);
	} catch {
		throw new HttpFail(400, 'Invalid push subscription.');
	}
	if (url.protocol !== 'https:' || !p256dh || !auth || !allowed(url.hostname.toLowerCase())) {
		throw new HttpFail(400, 'That push service is not supported.');
	}
	await event.locals.services.accounts.addPush(ctx, { endpoint, p256dh, auth }, event.request.headers.get('user-agent')?.slice(0, 512) ?? null);
	record(event, (a) => a.count('feature', 'push'));
	return json({ ok: true });
});
