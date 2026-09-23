// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { fromB64Url, randomBytes, toB64Url, utf8 } from '../crypto/bytes.js';

// web push encryption per RFC 8291 (key agreement) + RFC 8188 (aes128gcm), webcrypto only
// single record layout: salt(16) || record size(4be) || keyid len(1) || our pubkey(65) || ciphertext

const RECORD_SIZE = 4096;
// record size minus the gcm tag minus the delimiter byte
export const MAX_PLAINTEXT = RECORD_SIZE - 16 - 1;

export interface SubscriptionKeys {
	// ecdh public key, base64url, 65 bytes uncompressed
	p256dh: string;
	// 16-byte auth secret, base64url
	auth: string;
}

export interface EncryptOptions {
	// test hook: fixed ephemeral keypair
	ephemeral?: { publicKey: Uint8Array<ArrayBuffer>; privateKey: Uint8Array<ArrayBuffer> };
	// test hook: fixed salt
	salt?: Uint8Array<ArrayBuffer>;
}

async function hkdf(
	salt: Uint8Array<ArrayBuffer>,
	ikm: ArrayBuffer | Uint8Array<ArrayBuffer>,
	info: Uint8Array<ArrayBuffer>,
	bytes: number
): Promise<Uint8Array<ArrayBuffer>> {
	const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
	return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}

const concat = (...parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
	const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
	let at = 0;
	for (const p of parts) {
		out.set(p, at);
		at += p.length;
	}
	return out;
};

async function ephemeralKeyPair(fixed: EncryptOptions['ephemeral']) {
	if (fixed) {
		const jwk = {
			kty: 'EC',
			crv: 'P-256',
			x: toB64Url(fixed.publicKey.slice(1, 33)),
			y: toB64Url(fixed.publicKey.slice(33, 65)),
			d: toB64Url(fixed.privateKey),
			ext: true
		};
		return {
			privateKey: await crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']),
			publicRaw: fixed.publicKey
		};
	}
	const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
	return {
		privateKey: pair.privateKey,
		publicRaw: new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
	};
}

export async function encryptWebPush(
	plaintext: Uint8Array<ArrayBuffer>,
	sub: SubscriptionKeys,
	opts: EncryptOptions = {}
): Promise<Uint8Array<ArrayBuffer>> {
	if (plaintext.length > MAX_PLAINTEXT) throw new Error('Push payload too large.');
	const uaPublic = fromB64Url(sub.p256dh);
	const authSecret = fromB64Url(sub.auth);
	if (uaPublic.length !== 65 || authSecret.length !== 16) throw new Error('Malformed push subscription keys.');

	const eph = await ephemeralKeyPair(opts.ephemeral);
	const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
	const ecdh = await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, eph.privateKey, 256);

	// RFC 8291 §3.4: mix shared secret with the auth secret and both pubkeys
	const keyInfo = concat(utf8.encode('WebPush: info\0'), uaPublic, eph.publicRaw);
	const ikm = await hkdf(authSecret, ecdh, keyInfo, 32);

	// RFC 8188 §2.2/2.3: derive content key + nonce from a fresh salt
	const salt = opts.salt ?? randomBytes(16);
	const cek = await hkdf(salt, ikm, utf8.encode('Content-Encoding: aes128gcm\0'), 16);
	const nonce = await hkdf(salt, ikm, utf8.encode('Content-Encoding: nonce\0'), 12);

	// last (only) record ends with the 0x02 delimiter
	const record = concat(plaintext, new Uint8Array([2]));
	const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
	const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, record));

	const header = new Uint8Array(21);
	header.set(salt, 0);
	new DataView(header.buffer).setUint32(16, RECORD_SIZE, false);
	header[20] = eph.publicRaw.length;
	return concat(header, eph.publicRaw, ciphertext);
}
