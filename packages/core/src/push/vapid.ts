// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { fromB64Url, toB64Url, utf8 } from '../crypto/bytes.js';

// vapid (RFC 8292): signs a short-lived jwt with the ecdsa key the browser got at subscribe time

export interface VapidConfig {
	// p-256 pubkey, 65 bytes, base64url, sent to browsers as applicationServerKey
	publicKey: string;
	// private scalar, 32 bytes, base64url, keep secret
	privateKey: string;
	// mailto: or https: contact for the push service to reach us
	subject: string;
}

export async function generateVapidKeys(): Promise<Pick<VapidConfig, 'publicKey' | 'privateKey'>> {
	const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
	const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
	const raw = new Uint8Array(65);
	raw[0] = 4;
	raw.set(fromB64Url(jwk.x!), 1);
	raw.set(fromB64Url(jwk.y!), 33);
	return { publicKey: toB64Url(raw), privateKey: jwk.d! };
}

async function signingKey(v: VapidConfig): Promise<CryptoKey> {
	const pub = fromB64Url(v.publicKey);
	return crypto.subtle.importKey(
		'jwk',
		{ kty: 'EC', crv: 'P-256', x: toB64Url(pub.slice(1, 33)), y: toB64Url(pub.slice(33, 65)), d: v.privateKey, ext: true },
		{ name: 'ECDSA', namedCurve: 'P-256' },
		false,
		['sign']
	);
}

const b64json = (o: unknown) => toB64Url(utf8.encode(JSON.stringify(o)));

export async function vapidAuthorization(endpoint: string, vapid: VapidConfig, nowMs: number): Promise<string> {
	const aud = new URL(endpoint).origin;
	const signingInput = `${b64json({ typ: 'JWT', alg: 'ES256' })}.${b64json({
		aud,
		// services reject tokens valid over 24h, stay well inside that
		exp: Math.floor(nowMs / 1000) + 12 * 3600,
		sub: vapid.subject
	})}`;
	// webcrypto's ECDSA output is already the raw r||s form JWS ES256 wants
	const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await signingKey(vapid), utf8.encode(signingInput)));
	return `vapid t=${signingInput}.${toB64Url(sig)}, k=${vapid.publicKey}`;
}
