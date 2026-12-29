// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { fromB64Url, toB64Url, utf8d } from '../crypto/bytes.js';
import { encryptWebPush, MAX_PLAINTEXT } from './encrypt.js';
import { generateVapidKeys, vapidAuthorization } from './vapid.js';
import { sendWebPush } from './send.js';
import { explainPushFailure } from './explain.js';

describe('RFC 8291 encryption', () => {
	const asPublic = fromB64Url('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
	const asPrivate = fromB64Url('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw');
	const uaPublic = 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4';
	const auth = 'BTBZMqHH6r4Tts7J_aSIgg';
	const salt = fromB64Url('DGv6ra1nlYgDCS1FRnbzlw');
	const plaintext = fromB64Url('V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24');

	const header = fromB64Url('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
	const ciphertext = fromB64Url('8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ');

	it('decodes to the message the RFC says it does', () => {
		expect(utf8d.decode(plaintext)).toBe('When I grow up, I want to be a watermelon');
	});

	it('reproduces the RFC output exactly', async () => {
		const body = await encryptWebPush(plaintext, { p256dh: uaPublic, auth }, { ephemeral: { publicKey: asPublic, privateKey: asPrivate }, salt });
		expect(header.length).toBe(86);
		expect([...body]).toEqual([...header, ...ciphertext]);
	});

	it('produces a fresh salt and key each time, and the layout the spec requires', async () => {
		const a = await encryptWebPush(plaintext, { p256dh: uaPublic, auth });
		const b = await encryptWebPush(plaintext, { p256dh: uaPublic, auth });
		expect(toB64Url(a)).not.toBe(toB64Url(b));
		expect(new DataView(a.buffer).getUint32(16, false)).toBe(4096);
		expect(a[20]).toBe(65);
		expect(a[21]).toBe(0x04);
		expect(a.length).toBe(86 + plaintext.length + 1 + 16);
	});

	it('refuses oversized payloads and malformed subscription keys', async () => {
		await expect(encryptWebPush(new Uint8Array(MAX_PLAINTEXT + 1), { p256dh: uaPublic, auth })).rejects.toThrow(/too large/);
		await expect(encryptWebPush(plaintext, { p256dh: 'AAAA', auth })).rejects.toThrow(/Malformed/);
	});
});

describe('VAPID (RFC 8292)', () => {
	it('signs a JWT the public key verifies, scoped to the push service and short-lived', async () => {
		const keys = await generateVapidKeys();
		const now = 1_800_000_000_000;
		const header = await vapidAuthorization('https://push.example.net/wpush/v2/abc', { ...keys, subject: 'mailto:ops@example.com' }, now);

		const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header)!;
		expect(m[4]).toBe(keys.publicKey);
		const claims = JSON.parse(utf8d.decode(fromB64Url(m[2]!)));
		expect(claims).toEqual({ aud: 'https://push.example.net', exp: now / 1000 + 12 * 3600, sub: 'mailto:ops@example.com' });
		expect(JSON.parse(utf8d.decode(fromB64Url(m[1]!)))).toEqual({ typ: 'JWT', alg: 'ES256' });

		const pub = fromB64Url(keys.publicKey);
		const verifyKey = await crypto.subtle.importKey(
			'jwk',
			{ kty: 'EC', crv: 'P-256', x: toB64Url(pub.slice(1, 33)), y: toB64Url(pub.slice(33, 65)) },
			{ name: 'ECDSA', namedCurve: 'P-256' },
			false,
			['verify']
		);
		const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, verifyKey, fromB64Url(m[3]!), new TextEncoder().encode(`${m[1]}.${m[2]}`));
		expect(ok).toBe(true);
		expect(fromB64Url(m[3]!).length).toBe(64);
	});

	it('generates a 65-byte uncompressed public key and a 32-byte private scalar', async () => {
		const k = await generateVapidKeys();
		expect(fromB64Url(k.publicKey).length).toBe(65);
		expect(fromB64Url(k.publicKey)[0]).toBe(4);
		expect(fromB64Url(k.privateKey).length).toBe(32);
	});
});

describe('sendWebPush', () => {
	async function target() {
		const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
		return {
			privateKey: pair.privateKey,
			sub: {
				endpoint: 'https://push.example.net/send/dQw4w9WgXcQ',
				p256dh: toB64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
				auth: toB64Url(crypto.getRandomValues(new Uint8Array(16)))
			}
		};
	}
	const vapidPromise = generateVapidKeys().then((k) => ({ ...k, subject: 'mailto:ops@example.com' }));

	it('posts an encrypted body with the headers the push service requires', async () => {
		const { sub } = await target();
		const vapid = await vapidPromise;
		let seen: { url: string; init: RequestInit } | null = null;
		const fakeFetch = (async (url: string, init: RequestInit) => {
			seen = { url, init };
			return new Response(null, { status: 201 });
		}) as unknown as typeof fetch;

		const r = await sendWebPush(sub, JSON.stringify({ title: 'Secret grade info' }), vapid, { fetch: fakeFetch, ttl: 60, urgency: 'high' });
		expect(r).toEqual({ ok: true, status: 201, gone: false });
		expect(seen!.url).toBe(sub.endpoint);
		const h = seen!.init.headers as Record<string, string>;
		expect(h['content-encoding']).toBe('aes128gcm');
		expect(h.ttl).toBe('60');
		expect(h.urgency).toBe('high');
		expect(h.authorization).toMatch(/^vapid t=.+, k=/);
		expect(utf8d.decode(seen!.init.body as Uint8Array)).not.toContain('Secret grade info');
	});

	it('flags subscriptions the service reports as gone, and treats other failures as plain failures', async () => {
		const { sub } = await target();
		const vapid = await vapidPromise;
		const respond = (status: number) => (async () => new Response(null, { status })) as unknown as typeof fetch;
		expect(await sendWebPush(sub, 'x', vapid, { fetch: respond(410) })).toEqual({ ok: false, status: 410, gone: true });
		expect(await sendWebPush(sub, 'x', vapid, { fetch: respond(404) })).toMatchObject({ gone: true });
		expect(await sendWebPush(sub, 'x', vapid, { fetch: respond(500) })).toEqual({ ok: false, status: 500, gone: false });
	});

	it('never follows a redirect, and counts one as a plain failure', async () => {
		const { sub } = await target();
		let init: RequestInit | null = null;
		const fakeFetch = (async (_url: string, i: RequestInit) => {
			init = i;
			return new Response(null, { status: 307, headers: { location: 'https://elsewhere.example/' } });
		}) as unknown as typeof fetch;
		expect(await sendWebPush(sub, 'x', await vapidPromise, { fetch: fakeFetch })).toEqual({ ok: false, status: 307, gone: false });
		expect(init!.redirect).toBe('manual');
	});

	it('will not post to a non-https endpoint', async () => {
		const { sub } = await target();
		await expect(sendWebPush({ ...sub, endpoint: 'http://internal.example/x' }, 'x', await vapidPromise, { fetch: (async () => new Response()) as unknown as typeof fetch })).rejects.toThrow(/https/);
	});
});

describe('explainPushFailure', () => {
	const r = (o: Partial<Parameters<typeof explainPushFailure>[0]>) => ({ tried: 1, delivered: 0, removed: 0, rejected: [], ...o });

	it('says nothing when a device got the message', () => {
		expect(explainPushFailure(r({ delivered: 1, rejected: [403] }))).toBeNull();
	});

	it('separates no subscription, an expired one, a refusal, an outage and an unreachable service', () => {
		expect(explainPushFailure(r({ tried: 0 }))).toMatchObject({ status: 409, message: expect.stringMatching(/No device/) });
		expect(explainPushFailure(r({ removed: 1 }))).toMatchObject({ status: 409, message: expect.stringMatching(/expired/) });
		expect(explainPushFailure(r({ rejected: [403] }))).toMatchObject({ status: 502, message: expect.stringMatching(/refused.*403/) });
		expect(explainPushFailure(r({ rejected: [503] }))).toMatchObject({ status: 502, message: expect.stringMatching(/trouble.*503/) });
		expect(explainPushFailure(r({ rejected: [0] }))).toMatchObject({ status: 502, message: expect.stringMatching(/Could not reach/) });
	});
});
