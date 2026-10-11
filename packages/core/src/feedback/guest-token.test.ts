import { describe, expect, it } from 'vitest';
import { GUEST_TOKEN_TTL_MS, guestName, signGuestToken, verifyGuestToken } from './guest-token.js';

const SECRET = 'test-session-secret';
const NOW = 1_761_436_800_000;

describe('guestName', () => {
	it('keeps the part before an @ and lowercases it, like the skyward-id hash', () => {
		expect(guestName('  S123456@k12.planoisd.net ')).toBe('s123456');
		expect(guestName('Jane.Doe')).toBe('jane.doe');
	});
});

describe('signGuestToken / verifyGuestToken', () => {
	it('round-trips to the normalised username', async () => {
		const t = await signGuestToken(SECRET, 'S123456', NOW);
		expect(t.startsWith('v1.')).toBe(true);
		expect(await verifyGuestToken(SECRET, t, NOW)).toBe('s123456');
	});

	it('expires after 90 days', async () => {
		const t = await signGuestToken(SECRET, 's123456', NOW);
		expect(await verifyGuestToken(SECRET, t, NOW + GUEST_TOKEN_TTL_MS - 1_000)).toBe('s123456');
		expect(await verifyGuestToken(SECRET, t, NOW + GUEST_TOKEN_TTL_MS)).toBeNull();
	});

	it('refuses a token signed under another secret', async () => {
		const t = await signGuestToken('other-secret', 's123456', NOW);
		expect(await verifyGuestToken(SECRET, t, NOW)).toBeNull();
	});

	it('refuses a swapped username even with the original mac', async () => {
		const [v, , mac] = (await signGuestToken(SECRET, 's123456', NOW)).split('.');
		const body = btoa(JSON.stringify({ u: 's654321', exp: NOW / 1000 + 3600 })).replace(/=+$/, '');
		expect(await verifyGuestToken(SECRET, `${v}.${body}.${mac}`, NOW)).toBeNull();
	});

	it('refuses junk without throwing', async () => {
		for (const t of [undefined, 42, '', 'v1', 'v1.a.b', 'v2.a.b', 'v1.a.b.c', 'x'.repeat(600)]) {
			expect(await verifyGuestToken(SECRET, t, NOW)).toBeNull();
		}
	});

	it('will not sign an empty name', async () => {
		await expect(signGuestToken(SECRET, ' @plano ', NOW)).rejects.toThrow();
	});
});
