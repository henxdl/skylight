// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it, beforeEach } from 'vitest';
import { AccountService, toB64Url, randomBytes, type SessionContext } from '@skylight/core';
import { SqlAccountStore } from '@skylight/adapter-sql';
import { NodeSqliteDriver } from './index.js';

const PW = 'correct horse battery staple';

let clock = 1_800_000_000_000;
let db: NodeSqliteDriver;
let svc: AccountService;

async function signup(n: number): Promise<SessionContext> {
	const { cookie } = await svc.signup({
		username: `user${n}`,
		password: PW,
		tier: 1,
		skyward: { username: `student${n}`, password: 'x' }
	});
	return (await svc.resolve(cookie))!;
}

beforeEach(async () => {
	clock = 1_800_000_000_000;
	db = new NodeSqliteDriver(':memory:');
	const store = new SqlAccountStore(db);
	await store.migrate();
	svc = new AccountService(store, {
		sessionSecret: 's'.repeat(48),
		iterations: 1000,
		now: () => clock,
		verifySkyward: async () => {}
	});
});

describe('handoff', () => {
	it('signs the phone in with a new session that opens the same vault', async () => {
		const ctx = await signup(1);
		await (await svc.vault(ctx)).saveCredentials({ username: 'student1', password: 'x' });
		const h = await svc.createHandoff(ctx);
		expect(h.exp).toBe(clock + 120_000);
		expect(await svc.handoffState(ctx, h.id)).toBe('waiting');

		const issued = (await svc.redeemHandoff(h.id, h.key))!;
		const phone = (await svc.resolve(issued.cookie))!;
		expect(phone.user.id).toBe(ctx.user.id);
		expect(phone.sessionId).not.toBe(ctx.sessionId);
		expect(await (await svc.vault(phone)).loadCredentials()).toEqual({
			username: 'student1',
			password: 'x'
		});
		expect(await svc.handoffState(ctx, h.id)).toBe('used');
	});

	it('stores neither the id, the key nor the kek in the clear', async () => {
		const ctx = await signup(1);
		const h = await svc.createHandoff(ctx);
		const rows = JSON.stringify(await db.all('SELECT * FROM handoffs'));
		for (const s of [h.id, h.key, toB64Url(ctx.kek)]) expect(rows).not.toContain(s);
		await svc.redeemHandoff(h.id, h.key);
		expect(await db.first<{ ciphertext: string }>('SELECT ciphertext FROM handoffs')).toEqual({
			ciphertext: ''
		});
	});

	it('works once, even when two redeems race', async () => {
		const ctx = await signup(1);
		const h = await svc.createHandoff(ctx);
		const r = await Promise.all([svc.redeemHandoff(h.id, h.key), svc.redeemHandoff(h.id, h.key)]);
		expect(r.filter(Boolean)).toHaveLength(1);
		expect(await svc.redeemHandoff(h.id, h.key)).toBeNull();
	});

	it('fails after two minutes and gets cleaned up by the next one', async () => {
		const ctx = await signup(1);
		const h = await svc.createHandoff(ctx);
		clock += 120_000;
		expect(await svc.handoffState(ctx, h.id)).toBe('expired');
		expect(await svc.redeemHandoff(h.id, h.key)).toBeNull();
		await svc.createHandoff(ctx);
		expect((await db.first<{ n: number }>('SELECT count(*) AS n FROM handoffs'))!.n).toBe(1);
	});

	it('fails with a wrong or malformed key and stays usable', async () => {
		const ctx = await signup(1);
		const h = await svc.createHandoff(ctx);
		expect(await svc.redeemHandoff(h.id, toB64Url(randomBytes(32)))).toBeNull();
		expect(await svc.redeemHandoff(h.id, 'not a key!')).toBeNull();
		expect(await svc.redeemHandoff(h.id, '')).toBeNull();
		expect(await svc.redeemHandoff('unknown', h.key)).toBeNull();
		expect(await svc.handoffState(ctx, h.id)).toBe('waiting');
		expect(await svc.redeemHandoff(h.id, h.key)).not.toBeNull();
	});

	it("hides a handoff's state from a different user", async () => {
		const a = await signup(1);
		const b = await signup(2);
		const h = await svc.createHandoff(a);
		expect(await svc.handoffState(b, h.id)).toBe('expired');
		await svc.redeemHandoff(h.id, h.key);
		expect(await svc.handoffState(b, h.id)).toBe('expired');
	});

	it('is cancelled when the computer signs out first', async () => {
		const ctx = await signup(1);
		const h = await svc.createHandoff(ctx);
		await svc.logout(ctx);
		expect(await svc.redeemHandoff(h.id, h.key)).toBeNull();
	});

	it('goes away with the account', async () => {
		const ctx = await signup(1);
		await svc.createHandoff(ctx);
		await svc.deleteAccount(ctx, PW);
		expect((await db.first<{ n: number }>('SELECT count(*) AS n FROM handoffs'))!.n).toBe(0);
	});
});
