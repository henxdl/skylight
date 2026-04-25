import { fromB64Url, toB64Url } from '../crypto/bytes.js';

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



