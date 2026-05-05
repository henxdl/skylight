import { describe, expect, it, beforeEach } from 'vitest';
import {
	AccountService,
	AuthError,
	type AccountConfig
} from '@skylight/core';
import { SqlAccountStore } from '@skylight/adapter-sql';
import { MemoryRateLimiter, NodeSqliteDriver } from './index.js';

const SECRET = 's'.repeat(48);
const MASTER = 'm'.repeat(48);
const PW = 'correct horse battery staple';
const sky = (n = 1, password = 'Sky-w4rd!pass') => ({ username: `student${n}`, password });
const SKYWARD = sky(1);

let clock = 1_800_000_000_000;
let db: NodeSqliteDriver;
let store: SqlAccountStore;
let verifyCalls: string[] = [];

async function make(overrides: Partial<AccountConfig> = {}) {
	db = new NodeSqliteDriver(':memory:');
	store = new SqlAccountStore(db);
	await store.migrate();
	return new AccountService(store, {
		sessionSecret: SECRET,
		masterKek: MASTER,
		iterations: 1000,
		now: () => clock,
		verifySkyward: async (c) => {
			verifyCalls.push(c.username);
			if (c.password === 'bad') throw new AuthError('skyward-rejected');
			if (c.password === 'down') throw new AuthError('skyward-unreachable');
		},
		...overrides
	});
}

const count = async (table: string, where = '1=1', params: string[] = []) =>
	(await db.first<{ n: number }>(`SELECT count(*) AS n FROM ${table} WHERE ${where}`, params))!.n;
const rejects = async (p: Promise<unknown>, code: string) =>
	expect(p).rejects.toMatchObject({ name: 'AuthError', code });

let svc: AccountService;
beforeEach(async () => {
	clock = 1_800_000_000_000;
	verifyCalls = [];
	svc = await make();
});

describe('signup verifies the student by their Skyward login', () => {
	it('requires a working Skyward login for every tier, and creates nothing when it fails', async () => {
		for (const tier of [1, 2] as const) {
			await rejects(svc.signup({ username: 'a@b.co', password: PW, tier, skyward: sky(1, 'bad') }), 'skyward-rejected');
			await rejects(svc.signup({ username: 'a@b.co', password: PW, tier, skyward: sky(1, 'down') }), 'skyward-unreachable');
			await rejects(svc.signup({ username: 'a@b.co', password: PW, tier, skyward: { username: '', password: '' } }), 'skyward-required');
		}
		expect(await count('users')).toBe(0);
	});

	it('allows one account per student, whatever the case of the username', async () => {
		await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: sky(1) });
		await rejects(svc.signup({ username: 'other@b.co', password: PW, tier: 1, skyward: { username: ' STUDENT1 ', password: 'x' } }), 'skyward-taken');
		expect(verifyCalls).toEqual(['student1']);
	});

	it('stores only a keyed hash of the Skyward username, never the username', async () => {
		await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: SKYWARD });
		const row = (await db.first<{ skyward_hash: string }>('SELECT skyward_hash FROM users'))!;
		expect(row.skyward_hash).not.toContain('student1');
		expect(JSON.stringify(await db.all('SELECT * FROM users'))).not.toContain('student1');
		const other = await make({ identitySecret: 'i'.repeat(48) });
		await other.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: SKYWARD });
		expect((await db.first<{ skyward_hash: string }>('SELECT skyward_hash FROM users'))!.skyward_hash).not.toBe(row.skyward_hash);
	});
});

describe('signup and login', () => {
	it('creates an account with a wrapped key and the Skyward login stored encrypted', async () => {
		const { cookie, user } = await svc.signup({ username: 'A@Example.com ', password: PW, tier: 1, skyward: SKYWARD });
		expect(user.email).toBe('a@example.com');
		expect(await count('user_keys')).toBe(1);
		expect(await count('blobs')).toBe(1);
		expect(await (await svc.vault((await svc.resolve(cookie))!)).loadCredentials()).toEqual(SKYWARD);
	});

	it('rejects bad usernames, short passwords and duplicate usernames', async () => {
		await rejects(svc.signup({ username: 'no', password: PW, tier: 1, skyward: SKYWARD }), 'bad-username');
		await rejects(svc.signup({ username: 'a@b.co', password: 'short', tier: 1, skyward: SKYWARD }), 'weak-password');
		await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: sky(1) });
		await rejects(svc.signup({ username: 'A@B.CO', password: PW, tier: 1, skyward: sky(2) }), 'username-taken');
	});



	it('logs in with the right password and gives the same error for a wrong password or unknown username', async () => {
		await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: SKYWARD });
		expect((await svc.login({ username: 'a@b.co', password: PW })).user.email).toBe('a@b.co');
		await rejects(svc.login({ username: 'a@b.co', password: 'wrong wrong wrong' }), 'invalid-credentials');
		await rejects(svc.login({ username: 'who@b.co', password: PW }), 'invalid-credentials');
	});

	it('never stores the passwords or the KEK', async () => {
		await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: SKYWARD });
		const dump = JSON.stringify([
			await db.all('SELECT * FROM users'),
			await db.all('SELECT * FROM user_keys'),
			await db.all('SELECT * FROM blobs'),
			await db.all('SELECT * FROM sessions')
		]);
		for (const secret of [PW, SKYWARD.password, SKYWARD.username]) expect(dump).not.toContain(secret);
	});
});

describe('sessions', () => {
	it('resolves a valid cookie, and not a forged, revoked or expired one', async () => {
		const { cookie } = await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: SKYWARD });
		const ctx = (await svc.resolve(cookie))!;
		expect(ctx.user.email).toBe('a@b.co');
		expect(await svc.resolve(cookie.slice(0, -3) + 'AAA')).toBeNull();
		expect(await svc.resolve(undefined)).toBeNull();

		await svc.logout(ctx);
		expect(await svc.resolve(cookie)).toBeNull();

		const { cookie: c2 } = await svc.login({ username: 'a@b.co', password: PW });
		clock += 8 * 24 * 3600 * 1000;
		expect(await svc.resolve(c2)).toBeNull();
	});

	it('a cookie sealed with another secret is rejected', async () => {
		const { cookie } = await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: SKYWARD });
		const other = new AccountService(store, { sessionSecret: 'z'.repeat(48), iterations: 1000, now: () => clock });
		expect(await other.resolve(cookie)).toBeNull();
	});
});

describe('tier 1: credentials encrypted under the password', () => {
	it('round-trips through the vault, and the stored blob does not open under another user', async () => {
		const { cookie, user } = await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: SKYWARD });
		const vault = await svc.vault((await svc.resolve(cookie))!);
		expect(await vault.loadCredentials()).toEqual(SKYWARD);

		const { cookie: c2, user: u2 } = await svc.signup({ username: 'b@b.co', password: PW, tier: 1, skyward: sky(2) });
		const row = (await store.getBlob(user.id, 'credential'))!;
		await store.putBlob(u2.id, 'credential', row.ciphertext, clock);
		await expect((await svc.vault((await svc.resolve(c2))!)).loadCredentials()).rejects.toThrow();
	});

	it('cannot be opened by the server alone', async () => {
		const { user } = await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: SKYWARD });
		expect(await svc.serverVault(user)).toBeNull();
		expect((await store.getKeys(user.id))!.wrapSrv).toBeNull();
	});

});

describe('tier 2: background sync via the server-wrapped key', () => {
	it('opens with the master key and yields the same credentials', async () => {
		const { user } = await svc.signup({ username: 'a@b.co', password: PW, tier: 2, skyward: SKYWARD });
		expect(await (await svc.serverVault(user))!.loadCredentials()).toEqual(SKYWARD);
		expect((await svc.listBackgroundUsers()).map((u) => u.email)).toEqual(['a@b.co']);
	});

	it('is unavailable without a master key, and a different master key cannot open it', async () => {
		const noMaster = await make({ masterKek: null });
		await rejects(noMaster.signup({ username: 'a@b.co', password: PW, tier: 2, skyward: SKYWARD }), 'tier-unavailable');

		const a = await make();
		const { user } = await a.signup({ username: 'a@b.co', password: PW, tier: 2, skyward: SKYWARD });
		const wrongMaster = new AccountService(store, { sessionSecret: SECRET, masterKek: 'x'.repeat(48), iterations: 1000, now: () => clock });
		await expect(wrongMaster.serverVault(user)).rejects.toThrow();
	});
});


describe('changing things', () => {




});



describe('MemoryRateLimiter', () => {
	it('allows up to the limit per window, then blocks with a retry time, then resets', async () => {
		let t = 0;
		const rl = new MemoryRateLimiter(() => t);
		for (let i = 0; i < 3; i++) expect((await rl.hit('k', 3, 60)).allowed).toBe(true);
		const blocked = await rl.hit('k', 3, 60);
		expect(blocked).toEqual({ allowed: false, retryAfterSeconds: 60 });
		expect((await rl.hit('other', 3, 60)).allowed).toBe(true);
		t = 61_000;
		expect((await rl.hit('k', 3, 60)).allowed).toBe(true);
	});
});
