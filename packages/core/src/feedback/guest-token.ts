// signed proof that a guest synced as some skyward username, so their feedback can carry a name and get replies
import { fromB64Url, toB64Url, utf8, utf8d } from '../crypto/bytes.js';
import { deriveSecretKey } from '../crypto/kdf.js';
import { loginName } from '../accounts/login-name.js';

export const GUEST_TOKEN_TTL_MS = 90 * 86_400_000;
const VERSION = 'v1';
// a real token is ~130 chars, anything far past that is refused before any crypto
const MAX_LEN = 512;

// lowercased like the skyward-id hash, so "S123" and "s123@pisd.edu" are the same guest
export const guestName = (raw: string): string => loginName(raw).toLowerCase();

async function hmacKey(secret: string): Promise<CryptoKey> {
	return crypto.subtle.importKey(
		'raw',
		await deriveSecretKey(secret, 'guest-token'),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign', 'verify']
	);
}

export async function signGuestToken(
	secret: string,
	username: string,
	nowMs: number,
	ttlMs = GUEST_TOKEN_TTL_MS
): Promise<string> {
	const u = guestName(username);
	if (!u) throw new Error('empty guest name');
	const body = toB64Url(
		utf8.encode(JSON.stringify({ u, exp: Math.floor((nowMs + ttlMs) / 1000) }))
	);
	const mac = await crypto.subtle.sign(
		'HMAC',
		await hmacKey(secret),
		utf8.encode(`${VERSION}.${body}`)
	);
	return `${VERSION}.${body}.${toB64Url(new Uint8Array(mac))}`;
}

// null for anything forged, expired or malformed, the caller treats them all the same
export async function verifyGuestToken(
	secret: string,
	token: unknown,
	nowMs: number
): Promise<string | null> {
	if (typeof token !== 'string' || token.length > MAX_LEN) return null;
	const [v, body, mac, ...rest] = token.split('.');
	if (v !== VERSION || !body || !mac || rest.length) return null;
	try {
		// subtle.verify compares in constant time
		const ok = await crypto.subtle.verify(
			'HMAC',
			await hmacKey(secret),
			fromB64Url(mac),
			utf8.encode(`${v}.${body}`)
		);
		if (!ok) return null;
		const p = JSON.parse(utf8d.decode(fromB64Url(body))) as { u?: unknown; exp?: unknown };
		if (typeof p.u !== 'string' || !p.u || typeof p.exp !== 'number' || p.exp * 1000 <= nowMs)
			return null;
		return p.u;
	} catch {
		return null;
	}
}
