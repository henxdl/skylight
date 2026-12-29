// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { utf8 } from '../crypto/bytes.js';
import { encryptWebPush, MAX_PLAINTEXT } from './encrypt.js';
import { vapidAuthorization, type VapidConfig } from './vapid.js';

export interface PushTarget {
	endpoint: string;
	p256dh: string;
	auth: string;
}

export interface PushResult {
	ok: boolean;
	status: number;
	// service says this subscription is gone (404/410), delete it
	gone: boolean;
}

export interface SendOptions {
	fetch?: typeof fetch;
	now?: () => number;
	// seconds the service may hold it if the device's offline, default one day
	ttl?: number;
	urgency?: 'very-low' | 'low' | 'normal' | 'high';
}

export async function sendWebPush(
	target: PushTarget,
	payload: string,
	vapid: VapidConfig,
	options: SendOptions = {}
): Promise<PushResult> {
	const url = new URL(target.endpoint);
	// endpoint comes from the browser so it's attacker-influenced, never post to non-https
	if (url.protocol !== 'https:') throw new Error('Push endpoint must be https.');

	let bytes = utf8.encode(payload);
	if (bytes.length > MAX_PLAINTEXT) bytes = bytes.slice(0, MAX_PLAINTEXT);
	const body = await encryptWebPush(bytes, target);

	const res = await (options.fetch ?? fetch)(target.endpoint, {
		method: 'POST',
		headers: {
			authorization: await vapidAuthorization(target.endpoint, vapid, (options.now ?? Date.now)()),
			'content-encoding': 'aes128gcm',
			'content-type': 'application/octet-stream',
			ttl: String(options.ttl ?? 86_400),
			urgency: options.urgency ?? 'normal'
		},
		body,
		// a redirect would carry the vapid token and payload to a host the browser never named
		redirect: 'manual',
		// a stalled push service would hold up every other device and the cron run
		signal: AbortSignal.timeout(10_000)
	});
	await res.arrayBuffer().catch(() => undefined);
	return { ok: res.status >= 200 && res.status < 300, status: res.status, gone: res.status === 404 || res.status === 410 };
}
