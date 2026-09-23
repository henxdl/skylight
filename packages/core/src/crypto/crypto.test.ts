// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { randomBytes, timingSafeEqual, toB64Url, fromB64Url } from './bytes.js';
import { generateDek, open, openJson, seal, sealJson, unwrapDek, wrapDek } from './envelope.js';
import { PBKDF2_ITERATIONS, PBKDF2_MAX_ROUND, deriveAccountKeys, deriveSecretKey } from './kdf.js';
import { openCookie, sealCookie } from './sealed-cookie.js';

const FAST = 1000;
const salt = randomBytes(16);

describe('bytes', () => {
	it('round-trips base64url without padding', () => {
		for (const n of [0, 1, 2, 3, 31, 32, 33]) {
			const b = randomBytes(n);
			const s = toB64Url(b);
			expect(s).not.toMatch(/[+/=]/);
			expect([...fromB64Url(s)]).toEqual([...b]);
		}
	});
	it('compares in constant time, including lengths', () => {
		expect(timingSafeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2]))).toBe(true);
		expect(timingSafeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 3]))).toBe(false);
		expect(timingSafeEqual(new Uint8Array([1]), new Uint8Array([1, 0]))).toBe(false);
	});
});

describe('deriveAccountKeys', () => {
	it('is deterministic and separates the verifier from the KEK', async () => {
		const a = await deriveAccountKeys('correct horse', salt, FAST);
		const b = await deriveAccountKeys('correct horse', salt, FAST);
		expect([...a.verifier]).toEqual([...b.verifier]);
		expect([...a.kek]).toEqual([...b.kek]);
		expect([...a.verifier]).not.toEqual([...a.kek]);
	});
	it('changes with the password and with the salt', async () => {
		const a = await deriveAccountKeys('one', salt, FAST);
		expect([...(await deriveAccountKeys('two', salt, FAST)).kek]).not.toEqual([...a.kek]);
		expect([...(await deriveAccountKeys('one', randomBytes(16), FAST)).kek]).not.toEqual([...a.kek]);
	});
	it('treats visually identical unicode passwords the same (NFKC)', async () => {
		const a = await deriveAccountKeys('é', salt, FAST);
		const b = await deriveAccountKeys('é', salt, FAST);
		expect([...a.kek]).toEqual([...b.kek]);
	});
});

describe('deriveAccountKeys: rounds capped at 100k for Cloudflare Workers', () => {
	const pbkdf2 = async (material: Uint8Array<ArrayBuffer> | ArrayBuffer, salt: Uint8Array<ArrayBuffer>, iterations: number) =>
		crypto.subtle.deriveBits(
			{ name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
			await crypto.subtle.importKey('raw', material, 'PBKDF2', false, ['deriveBits']),
			256
		);
	const hkdf = async (master: ArrayBuffer, info: string) =>
		new Uint8Array(
			await crypto.subtle.deriveBits(
				{ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: new TextEncoder().encode(info) },
				await crypto.subtle.importKey('raw', master, 'HKDF', false, ['deriveBits']),
				256
			)
		);

	it('a total above the cap equals a manual chain of rounds', async () => {
		const password = 'chained password';
		const chained = await pbkdf2(await pbkdf2(new TextEncoder().encode(password), salt, 100_000), salt, 50_000);
		const got = await deriveAccountKeys(password, salt, 150_000);
		expect([...got.kek]).toEqual([...(await hkdf(chained, 'skylight/kek/v1'))]);
		expect([...got.verifier]).toEqual([...(await hkdf(chained, 'skylight/auth/v1'))]);
	});

	it('a total at or under the cap is one ordinary PBKDF2, and more work gives a different key', async () => {
		const single = await pbkdf2(new TextEncoder().encode('p'), salt, 100_000);
		expect([...(await deriveAccountKeys('p', salt, 100_000)).kek]).toEqual([...(await hkdf(single, 'skylight/kek/v1'))]);
		expect([...(await deriveAccountKeys('p', salt, 100_001)).kek]).not.toEqual([...(await deriveAccountKeys('p', salt, 100_000)).kek]);
	});

	it('the production total is more than one capped round', () => {
		expect(PBKDF2_ITERATIONS / PBKDF2_MAX_ROUND).toBe(6);
	});
});

describe('envelope', () => {
	const key = generateDek();

	it('round-trips and uses a fresh IV each time', async () => {
		const data = { username: 'u', password: 'p' };
		const one = await sealJson(key, data, 'cred:1');
		const two = await sealJson(key, data, 'cred:1');
		expect(one).not.toBe(two);
		expect(await openJson(key, one, 'cred:1')).toEqual(data);
	});

	it('does not contain the plaintext', async () => {
		expect(await seal(key, new TextEncoder().encode('hunter2-hunter2'), 'x')).not.toContain('hunter2');
	});

	it('fails with the wrong key, altered ciphertext, or a different context', async () => {
		const s = await sealJson(key, { a: 1 }, 'cred:alice');
		await expect(openJson(generateDek(), s, 'cred:alice')).rejects.toThrow();
		await expect(openJson(key, s, 'cred:mallory')).rejects.toThrow();
		const parts = s.split('.');
		parts[2] = (parts[2]![0] === 'A' ? 'B' : 'A') + parts[2]!.slice(1);
		await expect(open(key, parts.join('.'), 'cred:alice')).rejects.toThrow();
	});

	it('rejects a key of the wrong length and unknown formats', async () => {
		await expect(seal(new Uint8Array(16), new Uint8Array(1), '')).rejects.toThrow(/32-byte/);
		await expect(open(key, 'v9.a.b', '')).rejects.toThrow(/format/);
	});
});

describe('DEK wrapping', () => {
	it('opens with the right password and not the wrong one', async () => {
		const dek = generateDek();
		const { kek } = await deriveAccountKeys('right password', salt, FAST);
		const wrapped = await wrapDek(kek, dek, 'u1', 'user');
		expect([...(await unwrapDek(kek, wrapped, 'u1', 'user'))]).toEqual([...dek]);
		const wrong = (await deriveAccountKeys('wrong password', salt, FAST)).kek;
		await expect(unwrapDek(wrong, wrapped, 'u1', 'user')).rejects.toThrow();
	});

	it('password change rewraps the same DEK, so existing data still opens', async () => {
		const dek = generateDek();
		const oldKek = (await deriveAccountKeys('old', salt, FAST)).kek;
		const data = await sealJson(dek, { secret: 1 }, 'cred:u1');
		const wrappedOld = await wrapDek(oldKek, dek, 'u1', 'user');

		const recovered = await unwrapDek(oldKek, wrappedOld, 'u1', 'user');
		const newSalt = randomBytes(16);
		const newKek = (await deriveAccountKeys('new', newSalt, FAST)).kek;
		const wrappedNew = await wrapDek(newKek, recovered, 'u1', 'user');

		const dekAfter = await unwrapDek(newKek, wrappedNew, 'u1', 'user');
		expect(await openJson(dekAfter, data, 'cred:u1')).toEqual({ secret: 1 });
		await expect(unwrapDek(oldKek, wrappedNew, 'u1', 'user')).rejects.toThrow();
	});

	it('the server slot opens with the master key, per user, and never crosses users or slots', async () => {
		const dek = generateDek();
		const srvKey = await deriveSecretKey('master-kek-secret', 'srv-wrap', 'u1');
		const wrapped = await wrapDek(srvKey, dek, 'u1', 'srv');
		expect([...(await unwrapDek(srvKey, wrapped, 'u1', 'srv'))]).toEqual([...dek]);
		await expect(unwrapDek(await deriveSecretKey('master-kek-secret', 'srv-wrap', 'u2'), wrapped, 'u2', 'srv')).rejects.toThrow();
		await expect(unwrapDek(srvKey, wrapped, 'u1', 'user')).rejects.toThrow();
		await expect(unwrapDek(await deriveSecretKey('other-master', 'srv-wrap', 'u1'), wrapped, 'u1', 'srv')).rejects.toThrow();
	});
});

describe('sealed cookie', () => {
	const now = 1_800_000_000_000;

	it('round-trips its payload and hides it', async () => {
		const c = await sealCookie('s'.repeat(40), { sid: 'abc', kek: 'SECRETKEY' }, 60, now);
		expect(c).not.toContain('SECRETKEY');
		expect(await openCookie('s'.repeat(40), c, now)).toMatchObject({ sid: 'abc', kek: 'SECRETKEY' });
	});

	it('expires, with the expiry inside the sealed data', async () => {
		const c = await sealCookie('s'.repeat(40), { sid: 'abc' }, 60, now);
		expect(await openCookie('s'.repeat(40), c, now + 59_000)).not.toBeNull();
		expect(await openCookie('s'.repeat(40), c, now + 61_000)).toBeNull();
	});

	it('rejects the wrong secret, tampering, and garbage', async () => {
		const c = await sealCookie('s'.repeat(40), { sid: 'abc' }, 60, now);
		expect(await openCookie('x'.repeat(40), c, now)).toBeNull();
		expect(await openCookie('s'.repeat(40), c.slice(0, -2) + 'AA', now)).toBeNull();
		expect(await openCookie('s'.repeat(40), 'not a cookie', now)).toBeNull();
		expect(await openCookie('s'.repeat(40), '', now)).toBeNull();
	});
});
