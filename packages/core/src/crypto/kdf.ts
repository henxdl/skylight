// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { utf8 } from './bytes.js';

// hkdf branches "auth" (stored verifier) and "kek" (never stored) so the verifier reveals nothing about the kek
export const PBKDF2_ITERATIONS = 600_000;

// workers' webcrypto caps pbkdf2 at 100k rounds, so bigger totals chain capped rounds (same total attacker work)
export const PBKDF2_MAX_ROUND = 100_000;

export interface AccountKeys {
	verifier: Uint8Array<ArrayBuffer>;
	kek: Uint8Array<ArrayBuffer>;
}

const AUTH_INFO = utf8.encode('skylight/auth/v1');
const KEK_INFO = utf8.encode('skylight/kek/v1');

export async function deriveAccountKeys(
	password: string,
	salt: Uint8Array<ArrayBuffer>,
	iterations: number = PBKDF2_ITERATIONS
): Promise<AccountKeys> {
	let mat: Uint8Array<ArrayBuffer> | ArrayBuffer = utf8.encode(password.normalize('NFKC'));
	let left = iterations;
	while (left > 0) {
		const round = Math.min(PBKDF2_MAX_ROUND, left);
		const pw = await crypto.subtle.importKey('raw', mat, 'PBKDF2', false, ['deriveBits']);
		mat = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: round }, pw, 256);
		left -= round;
	}
	const master = mat as ArrayBuffer;
	const hk = await crypto.subtle.importKey('raw', master, 'HKDF', false, ['deriveBits']);
	const branch = async (info: Uint8Array<ArrayBuffer>) =>
		new Uint8Array(
			await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info }, hk, 256)
		);
	return { verifier: await branch(AUTH_INFO), kek: await branch(KEK_INFO) };
}

export async function deriveSecretKey(
	secret: string | Uint8Array<ArrayBuffer>,
	purpose: string,
	context = ''
): Promise<Uint8Array<ArrayBuffer>> {
	const raw = typeof secret === 'string' ? utf8.encode(secret) : secret;
	const hk = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveBits']);
	return new Uint8Array(
		await crypto.subtle.deriveBits(
			{
				name: 'HKDF',
				hash: 'SHA-256',
				salt: new Uint8Array(0),
				info: utf8.encode(`skylight/${purpose}/v1/${context}`)
			},
			hk,
			256
		)
	);
}
