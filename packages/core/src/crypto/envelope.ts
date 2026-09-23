// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { fromB64Url, randomBytes, toB64Url, utf8, utf8d } from './bytes.js';

// aad binds ciphertext to its owner+kind so it can't decrypt against another row
const VERSION = 'v1';

async function aesKey(raw: Uint8Array<ArrayBuffer>, usage: 'encrypt' | 'decrypt'): Promise<CryptoKey> {
	if (raw.length !== 32) throw new Error('Expected a 32-byte key.');
	return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, [usage]);
}

export async function seal(
	key: Uint8Array<ArrayBuffer>,
	plaintext: Uint8Array<ArrayBuffer>,
	aad: string
): Promise<string> {
	const iv = randomBytes(12);
	const ct = new Uint8Array(
		await crypto.subtle.encrypt(
			{ name: 'AES-GCM', iv, additionalData: utf8.encode(aad) },
			await aesKey(key, 'encrypt'),
			plaintext
		)
	);
	return `${VERSION}.${toB64Url(iv)}.${toB64Url(ct)}`;
}

export async function open(
	key: Uint8Array<ArrayBuffer>,
	sealed: string,
	aad: string
): Promise<Uint8Array<ArrayBuffer>> {
	const [v, iv, ct] = sealed.split('.');
	if (v !== VERSION || !iv || !ct) throw new Error('Unrecognised ciphertext format.');
	return new Uint8Array(
		await crypto.subtle.decrypt(
			{ name: 'AES-GCM', iv: fromB64Url(iv), additionalData: utf8.encode(aad) },
			await aesKey(key, 'decrypt'),
			fromB64Url(ct)
		)
	);
}

export const sealJson = (key: Uint8Array<ArrayBuffer>, value: unknown, aad: string) =>
	seal(key, utf8.encode(JSON.stringify(value)), aad);

export async function openJson<T>(key: Uint8Array<ArrayBuffer>, sealed: string, aad: string): Promise<T> {
	return JSON.parse(utf8d.decode(await open(key, sealed, aad))) as T;
}

export const generateDek = (): Uint8Array<ArrayBuffer> => randomBytes(32);

export const wrapDek = (
	wrappingKey: Uint8Array<ArrayBuffer>,
	dek: Uint8Array<ArrayBuffer>,
	userId: string,
	slot: 'user' | 'srv'
) => seal(wrappingKey, dek, `dek:${slot}:${userId}`);

export const unwrapDek = (
	wrappingKey: Uint8Array<ArrayBuffer>,
	wrapped: string,
	userId: string,
	slot: 'user' | 'srv'
) => open(wrappingKey, wrapped, `dek:${slot}:${userId}`);
