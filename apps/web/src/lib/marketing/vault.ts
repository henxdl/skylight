// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
// small copy of core/crypto for the security scene, keeps core out of the marketing bundle
import { CALCULUS, ENGLISH, GPA, PHYSICS } from './sample';

const ITERATIONS = 600_000;
const ROUND = 100_000;
const VERSION = 'v1';
const utf8 = new TextEncoder();
const utf8d = new TextDecoder();

export const TOTAL_ROUNDS = ITERATIONS;
export const ROUNDS_PER_CALL = ROUND;

export const UID = 'demo-student';
export const CARD = {
	login: 's.rivera4821',
	courses: [CALCULUS, PHYSICS, ENGLISH].map((c): [string, number] => [c.name, c.nw2]),
	gpa: GPA.cumulative
};

export interface Vault {
	salt: Uint8Array<ArrayBuffer>;
	kek: Uint8Array<ArrayBuffer>;
	deriveMs: number;
	data: string;
	wrapUser: string;
	wrapSrv: string;
	srv: Uint8Array<ArrayBuffer>;
}

export interface Attempt {
	kek: Uint8Array<ArrayBuffer>;
	deriveMs: number;
	ok: boolean;
	error: string | null;
	tryMs: number;
}

export function toB64Url(bytes: Uint8Array): string {
	return btoa(String.fromCharCode(...bytes))
		.replace(/\+/g, '-')
		.replace(/\//g, '_')
		.replace(/=+$/, '');
}

export function fromB64Url(s: string): Uint8Array<ArrayBuffer> {
	const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
	return out;
}

export const hex = (b: Uint8Array): string =>
	Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

export function bitsDiff(a: Uint8Array, b: Uint8Array): number {
	let n = 0;
	for (let i = 0; i < a.length; i++) {
		let x = (a[i] ?? 0) ^ (b[i] ?? 0);
		while (x) {
			n += x & 1;
			x >>= 1;
		}
	}
	return n;
}

const now = (): number => performance.now();

// same chain as deriveAccountKeys: capped pbkdf2 rounds, then the hkdf kek branch
export async function stretch(
	password: string,
	salt: Uint8Array<ArrayBuffer>,
	onround?: (done: number) => void
): Promise<{ kek: Uint8Array<ArrayBuffer>; ms: number }> {
	const t0 = now();
	let mat: Uint8Array<ArrayBuffer> | ArrayBuffer = utf8.encode(password.normalize('NFKC'));
	let left = ITERATIONS;
	while (left > 0) {
		const round = Math.min(ROUND, left);
		const pw = await crypto.subtle.importKey('raw', mat, 'PBKDF2', false, ['deriveBits']);
		mat = await crypto.subtle.deriveBits(
			{ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: round },
			pw,
			256
		);
		left -= round;
		onround?.(ITERATIONS - left);
	}
	const hk = await crypto.subtle.importKey('raw', mat as ArrayBuffer, 'HKDF', false, [
		'deriveBits'
	]);
	const kek = new Uint8Array(
		await crypto.subtle.deriveBits(
			{
				name: 'HKDF',
				hash: 'SHA-256',
				salt: new Uint8Array(0),
				info: utf8.encode('skylight/kek/v1')
			},
			hk,
			256
		)
	);
	return { kek, ms: now() - t0 };
}

async function srvKey(secret: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
	const hk = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
	return new Uint8Array(
		await crypto.subtle.deriveBits(
			{
				name: 'HKDF',
				hash: 'SHA-256',
				salt: new Uint8Array(0),
				info: utf8.encode(`skylight/srv-wrap/v1/${UID}`)
			},
			hk,
			256
		)
	);
}

async function seal(
	key: Uint8Array<ArrayBuffer>,
	plain: Uint8Array<ArrayBuffer>,
	aad: string
): Promise<string> {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const k = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
	const ct = new Uint8Array(
		await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8.encode(aad) }, k, plain)
	);
	return `${VERSION}.${toB64Url(iv)}.${toB64Url(ct)}`;
}

async function open(
	key: Uint8Array<ArrayBuffer>,
	sealed: string,
	aad: string
): Promise<Uint8Array<ArrayBuffer>> {
	const [v, iv, ct] = sealed.split('.');
	if (v !== VERSION || !iv || !ct) throw new Error('Unrecognised ciphertext format.');
	const k = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['decrypt']);
	return new Uint8Array(
		await crypto.subtle.decrypt(
			{ name: 'AES-GCM', iv: fromB64Url(iv), additionalData: utf8.encode(aad) },
			k,
			fromB64Url(ct)
		)
	);
}

export async function lock(password: string, onround?: (done: number) => void): Promise<Vault> {
	const salt = crypto.getRandomValues(new Uint8Array(16));
	const { kek, ms } = await stretch(password, salt, onround);
	const dek = crypto.getRandomValues(new Uint8Array(32));
	const srv = crypto.getRandomValues(new Uint8Array(32));
	return {
		salt,
		kek,
		deriveMs: ms,
		data: await seal(dek, utf8.encode(JSON.stringify(CARD)), `snapshot:${UID}`),
		wrapUser: await seal(kek, dek, `dek:user:${UID}`),
		wrapSrv: await seal(await srvKey(srv), dek, `dek:srv:${UID}`),
		srv
	};
}

// a guess must unwrap the data key first, same failure the server would hit
export async function attempt(
	v: Vault,
	password: string,
	onround?: (done: number) => void
): Promise<Attempt> {
	const { kek, ms } = await stretch(password, v.salt, onround);
	const t0 = now();
	try {
		await open(kek, v.wrapUser, `dek:user:${UID}`);
		return { kek, deriveMs: ms, ok: true, error: null, tryMs: now() - t0 };
	} catch (e) {
		return {
			kek,
			deriveMs: ms,
			ok: false,
			error: e instanceof Error ? e.name : 'Error',
			tryMs: now() - t0
		};
	}
}

export async function unlock(v: Vault, kek: Uint8Array<ArrayBuffer>): Promise<string> {
	const dek = await open(kek, v.wrapUser, `dek:user:${UID}`);
	return utf8d.decode(await open(dek, v.data, `snapshot:${UID}`));
}

export async function unlockSrv(v: Vault): Promise<boolean> {
	try {
		const dek = await open(await srvKey(v.srv), v.wrapSrv, `dek:srv:${UID}`);
		await open(dek, v.data, `snapshot:${UID}`);
		return true;
	} catch {
		return false;
	}
}
