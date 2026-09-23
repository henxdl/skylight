// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { utf8, utf8d } from './bytes.js';
import { open, seal } from './envelope.js';
import { deriveSecretKey } from './kdf.js';

// sealed under an hkdf'd server key so the browser can hold it but not read or forge it; carries the kek, which never touches the db
export async function sealCookie(
	secret: string,
	payload: Record<string, unknown>,
	ttlSeconds: number,
	nowMs: number
): Promise<string> {
	const key = await deriveSecretKey(secret, 'cookie');
	const body = utf8.encode(JSON.stringify({ ...payload, exp: Math.floor(nowMs / 1000) + ttlSeconds }));
	return seal(key, body, 'cookie');
}

export async function openCookie<T extends Record<string, unknown>>(
	secret: string,
	value: string,
	nowMs: number
): Promise<T | null> {
	try {
		const key = await deriveSecretKey(secret, 'cookie');
		const parsed = JSON.parse(utf8d.decode(await open(key, value, 'cookie'))) as T & { exp?: number };
		if (typeof parsed.exp !== 'number' || parsed.exp * 1000 <= nowMs) return null;
		return parsed;
	} catch {
		return null;
	}
}
