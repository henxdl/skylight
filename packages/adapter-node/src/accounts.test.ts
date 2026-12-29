// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it, beforeEach, vi } from 'vitest';
import {
	AccountService,
	AuthError,
	generateVapidKeys,
	runBackgroundSync,
	syncIntoVault,
	toB64Url,
	type AccountConfig,
	type ChangeSet,
	type VapidConfig
} from '@skylight/core';
import { SqlAccountStore } from '@skylight/adapter-sql';
import { MemoryRateLimiter, NodeSqliteDriver } from './index.js';

const SECRET = 's'.repeat(48);
const MASTER = 'm'.repeat(48);
const PW = 'correct horse battery staple';
const sky = (n = 1, password = 'Sky-w4rd!pass') => ({ username: `student${n}`, password });
const SKYWARD = sky(1);
const DAY = 86_400_000;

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
		expect(verifyCalls).toEqual(['student1', ' STUDENT1 ']);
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

	it('skips the Skyward check when the caller already verified the login (proof-backed signup)', async () => {
		const { user } = await svc.signup({ username: 'student1', password: PW, tier: 1, skyward: sky(1, 'bad') }, { verified: true });
		expect(user.email).toBe('student1');
		expect(verifyCalls).toEqual([]);
		await rejects(svc.signup({ username: 'other', password: PW, tier: 1, skyward: sky(1) }, { verified: true }), 'skyward-taken');
	});
});

describe('skyward usernames typed as a school email', () => {
	const MAIL = { username: ' Student1@MyPISD.net ', password: 'Sky-w4rd!pass' };

	it('refuses @mypisd.net on every path before skyward is asked, and never counts it as a match', async () => {
		await rejects(svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: MAIL }), 'skyward-domain');
		await rejects(svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: MAIL }, { verified: true }), 'skyward-domain');
		await rejects(svc.proveSkyward({ username: 'a@b.co', password: PW, tier: 1, skyward: MAIL }), 'skyward-domain');
		await rejects(svc.resetPassword({ skyward: MAIL, newPassword: 'swordfish99' }), 'skyward-domain');
		expect(verifyCalls).toEqual([]);
		expect(await count('users')).toBe(0);

		const ctx = (await svc.resolve((await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: sky(1, PW) })).cookie))!;
		verifyCalls = [];
		await rejects(svc.updateSkyward(ctx, MAIL), 'skyward-domain');
		await rejects(svc.setLocalLogin(ctx, PW, { ...MAIL, password: PW }, true), 'skyward-domain');
		await rejects(svc.matchesStudent(ctx.user, MAIL.username), 'skyward-domain');
		expect(await svc.checkProof('anything', MAIL)).toBe(false);
		expect(verifyCalls).toEqual([]);
	});

	it('still treats other @ forms as their own username, and keeps a mypisd.net skylight username valid', async () => {
		const { user } = await svc.signup({ username: 'x@mypisd.net', password: PW, tier: 1, skyward: { username: 'student1@k12.pisd.edu', password: 'p' } });
		expect(user.email).toBe('x@mypisd.net');
		expect(await svc.matchesStudent(user, ' STUDENT1@k12.pisd.edu ')).toBe(true);
		expect(await svc.matchesStudent(user, 'student1')).toBe(false);
	});
});

describe('login helpers', () => {
	it('tells whether a skylight username exists', async () => {
		await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: SKYWARD });
		expect(await svc.hasUsername(' A@B.co ')).toBe(true);
		expect(await svc.hasUsername('nobody')).toBe(false);
		expect(await svc.hasUsername('!')).toBe(false);
	});

	it('gives each username a stable device mark that depends on the server secret', async () => {
		const k = await svc.knownDevice('A@b.co');
		expect(k).toBe(await svc.knownDevice(' a@b.co '));
		expect(k).not.toBe(await svc.knownDevice('c@b.co'));
		expect(k).not.toBe(await (await make({ sessionSecret: 'o'.repeat(48) })).knownDevice('a@b.co'));
		expect(k).not.toContain('a@b.co');
	});
});

describe('skyward proof ahead of signup', () => {
	const input = { username: 'a@b.co', password: PW, tier: 1 as const, skyward: SKYWARD };

	it('reports each sign-in request as an auth step and seals a proof only that login opens', async () => {
		const s = await make({
			verifySkyward: async (_c, onRequest) => {
				for (let i = 0; i < 3; i++) onRequest?.();
			}
		});
		const seen: { stage: string; done: number; total: number; left: number }[] = [];
		const proof = await s.proveSkyward(input, (p) => seen.push(p));
		expect(seen.map((p) => p.done)).toEqual([0, 1, 2, 3]);
		expect(seen.every((p) => p.stage === 'auth' && p.total === 17 && p.left === 17 - p.done)).toBe(true);
		expect(await s.checkProof(proof, { username: ' STUDENT1 ', password: SKYWARD.password })).toBe(true);
		expect(await s.checkProof(proof, sky(1, 'other'))).toBe(false);
		expect(await s.checkProof(proof, sky(2))).toBe(false);
		expect(await s.checkProof(proof.slice(0, -2), SKYWARD)).toBe(false);
		expect(await s.checkProof('', SKYWARD)).toBe(false);
	});

	it('expires after ten minutes', async () => {
		const proof = await svc.proveSkyward(input);
		clock += 599_000;
		expect(await svc.checkProof(proof, SKYWARD)).toBe(true);
		clock += 2000;
		expect(await svc.checkProof(proof, SKYWARD)).toBe(false);
	});

	it('runs the signup input checks before skyward, and refuses a student who already has an account', async () => {
		await rejects(svc.proveSkyward({ ...input, password: 'short' }), 'weak-password');
		await rejects(svc.proveSkyward({ ...input, username: '!' }), 'bad-username');
		expect(verifyCalls).toEqual([]);
		await rejects(svc.proveSkyward({ ...input, skyward: sky(1, 'bad') }), 'skyward-rejected');
		await svc.signup(input);
		await rejects(svc.proveSkyward({ ...input, username: 'other' }), 'skyward-taken');
		expect(await count('users')).toBe(1);
	});

	it('a proof from another server secret does not open', async () => {
		const proof = await svc.proveSkyward(input);
		const other = await make({ sessionSecret: 'o'.repeat(48) });
		expect(await other.checkProof(proof, SKYWARD)).toBe(false);
	});
});

describe('signup with browser-only login', () => {
	const SAME = sky(1, PW);

	it('stores no credential blob, so localLogin is on from the start', async () => {
		const { cookie, user } = await svc.signup({ username: 'student1', password: PW, tier: 1, skyward: SAME }, { storeCredential: false });
		expect(await store.getBlob(user.id, 'credential')).toBeNull();
		expect(await svc.localLogin(user.id)).toBe(true);
		expect(await count('audit_log', "event = 'local-login-on'")).toBe(1);
		expect((await svc.resolve(cookie))!.user.id).toBe(user.id);
	});

	it('needs tier 1 and the Skylight password equal to the Skyward one', async () => {
		await rejects(svc.signup({ username: 'student1', password: PW, tier: 2, skyward: SAME }, { storeCredential: false }), 'tier-unavailable');
		await rejects(svc.signup({ username: 'student1', password: 'other password', tier: 1, skyward: SAME }, { storeCredential: false }), 'password-mismatch');
		expect(await count('users')).toBe(0);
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

	it('accepts a Skyward-style username with a dot in it', async () => {
		const { user } = await svc.signup({ username: 'first.last', password: PW, tier: 1, skyward: SKYWARD });
		expect(user.email).toBe('first.last');
	});

	it('trims the username, so a stray space does not make a second account', async () => {
		await svc.signup({ username: ' a@b.co', password: PW, tier: 1, skyward: sky(1) });
		await rejects(svc.signup({ username: 'a@b.co ', password: PW, tier: 1, skyward: sky(2) }), 'username-taken');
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
		clock += 31 * DAY;
		expect(await svc.resolve(c2)).toBeNull();
	});

	it('slides: a session in use a day after issue gets a fresh 30 days, an idle one still lapses', async () => {
		const { cookie, maxAge } = await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: SKYWARD });
		expect(maxAge).toBe(30 * 86_400);
		clock += 12 * 3600 * 1000;
		expect(await svc.renew((await svc.resolve(cookie))!)).toBeNull();

		// used every 20 days for 100 days, never signed out
		let c = cookie;
		for (let i = 0; i < 5; i++) {
			clock += 20 * DAY;
			const r = (await svc.renew((await svc.resolve(c))!))!;
			expect(r.maxAge).toBe(30 * 86_400);
			c = r.cookie;
		}
		const ctx = (await svc.resolve(c))!;
		expect(ctx.user.email).toBe('a@b.co');
		expect(ctx.expiresAt).toBe(clock + 30 * DAY);
		// the renewed cookie still carries the kek, so the vault opens
		expect(await (await svc.vault(ctx)).loadCredentials()).toEqual(SKYWARD);

		clock += 31 * DAY;
		expect(await svc.resolve(c)).toBeNull();
	});

	it('renewing keeps the session id, so sign out and password reset still end it', async () => {
		const { cookie } = await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: SKYWARD });
		clock += 2 * DAY;
		const ctx = (await svc.resolve(cookie))!;
		const r = (await svc.renew(ctx))!;
		expect((await svc.resolve(r.cookie))!.sessionId).toBe(ctx.sessionId);
		await svc.logout(ctx);
		expect(await svc.resolve(r.cookie)).toBeNull();
		expect(await svc.resolve(cookie)).toBeNull();

		const { cookie: c2 } = await svc.login({ username: 'a@b.co', password: PW });
		clock += 2 * DAY;
		const stale = (await svc.resolve(c2))!;
		await svc.resetPassword({ skyward: SKYWARD, newPassword: 'swordfish99' });
		// a renew that races the reset can't revive the revoked row
		const late = (await svc.renew(stale))!;
		expect(await svc.resolve(late.cookie)).toBeNull();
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

	it('stores and reads back the snapshot and activity feed', async () => {
		const { cookie } = await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: SKYWARD });
		const vault = await svc.vault((await svc.resolve(cookie))!);
		await vault.saveSnapshot({ version: 3, marker: 'snap' } as never);
		await vault.appendActivity({ at: '1', events: [], gpaBefore: null, gpaAfter: null });
		await vault.appendActivity({ at: '2', events: [], gpaBefore: null, gpaAfter: null });
		expect(((await vault.loadSnapshot()) as unknown as { marker: string }).marker).toBe('snap');
		expect((await vault.loadActivity()).map((a) => a.at)).toEqual(['2', '1']);
		expect(JSON.stringify(await db.all('SELECT ciphertext FROM blobs'))).not.toContain('snap');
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

describe('forgot password: prove the student with their Skyward login', () => {
	const NEW = 'swordfish99';

	it('sets a new password, kills old sessions and the old password, and signs the user in', async () => {
		const { cookie } = await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: SKYWARD });
		const issued = await svc.resetPassword({ skyward: SKYWARD, newPassword: NEW });
		expect(await svc.resolve(cookie)).toBeNull();
		expect((await svc.resolve(issued.cookie))!.user.email).toBe('a@b.co');
		await rejects(svc.login({ username: 'a@b.co', password: PW }), 'invalid-credentials');
		expect((await svc.login({ username: 'a@b.co', password: NEW })).user.email).toBe('a@b.co');
	});

	it('works with the Skyward password that is current now, not the one from signup', async () => {
		await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: sky(1, 'old-skyward-pass') });
		await svc.resetPassword({ skyward: sky(1, 'changed-skyward-pass'), newPassword: NEW });
		const { cookie } = await svc.login({ username: 'a@b.co', password: NEW });
		expect(await (await svc.vault((await svc.resolve(cookie))!)).loadCredentials()).toEqual(sky(1, 'changed-skyward-pass'));
	});

	it('tier 1: the old encrypted data is unrecoverable so it is discarded, and the login is stored fresh', async () => {
		const { cookie } = await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: SKYWARD });
		const before = await svc.vault((await svc.resolve(cookie))!);
		await before.saveSnapshot({ version: 3, marker: 'old' } as never);
		await before.appendActivity({ at: '1', events: [], gpaBefore: null, gpaAfter: null });

		const issued = await svc.resetPassword({ skyward: SKYWARD, newPassword: NEW });
		const vault = await svc.vault((await svc.resolve(issued.cookie))!);
		expect(await vault.loadCredentials()).toEqual(SKYWARD);
		expect(await vault.loadSnapshot()).toBeNull();
		expect(await vault.loadActivity()).toEqual([]);
		expect((await store.getKeys((await svc.resolve(issued.cookie))!.user.id))!.wrapSrv).toBeNull();
	});

	it('tier 2: the server-wrapped key recovers the data key, so nothing is lost', async () => {
		const { cookie, user } = await svc.signup({ username: 'a@b.co', password: PW, tier: 2, skyward: SKYWARD });
		const before = await svc.vault((await svc.resolve(cookie))!);
		await before.saveSnapshot({ version: 3, marker: 'kept' } as never);
		await before.appendActivity({ at: '7', events: [], gpaBefore: null, gpaAfter: null });

		const issued = await svc.resetPassword({ skyward: SKYWARD, newPassword: NEW });
		const vault = await svc.vault((await svc.resolve(issued.cookie))!);
		expect(((await vault.loadSnapshot()) as unknown as { marker: string }).marker).toBe('kept');
		expect((await vault.loadActivity()).map((a) => a.at)).toEqual(['7']);
		expect(await (await svc.serverVault(user))!.loadCredentials()).toEqual(SKYWARD);
		await rejects(svc.login({ username: 'a@b.co', password: PW }), 'invalid-credentials');
	});

	it('needs a working Skyward login and an existing account, and checks the new password', async () => {
		await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: SKYWARD });
		await rejects(svc.resetPassword({ skyward: sky(1, 'bad'), newPassword: NEW }), 'skyward-rejected');
		await rejects(svc.resetPassword({ skyward: sky(99), newPassword: NEW }), 'no-account');
		await rejects(svc.resetPassword({ skyward: SKYWARD, newPassword: 'short' }), 'weak-password');
		expect((await svc.login({ username: 'a@b.co', password: PW })).user.email).toBe('a@b.co');
	});

	it("one student can't reset another student's account", async () => {
		await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: sky(1) });
		await svc.signup({ username: 'b@b.co', password: PW, tier: 1, skyward: sky(2) });
		await svc.resetPassword({ skyward: sky(2), newPassword: NEW });
		expect((await svc.login({ username: 'a@b.co', password: PW })).user.email).toBe('a@b.co');
		await rejects(svc.login({ username: 'b@b.co', password: PW }), 'invalid-credentials');
	});
});

describe('changing things', () => {
	it('password change keeps the data readable, kills old sessions and the old password', async () => {
		const { cookie } = await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: SKYWARD });
		const ctx = (await svc.resolve(cookie))!;
		await rejects(svc.changePassword(ctx, 'not my password', 'a brand new password'), 'wrong-password');
		await rejects(svc.changePassword(ctx, PW, 'short'), 'weak-password');

		const issued = await svc.changePassword(ctx, PW, 'a brand new password');
		expect(await svc.resolve(cookie)).toBeNull();
		const vault = await svc.vault((await svc.resolve(issued.cookie))!);
		expect(await vault.loadCredentials()).toEqual(SKYWARD);

		await rejects(svc.login({ username: 'a@b.co', password: PW }), 'invalid-credentials');
		const again = await svc.login({ username: 'a@b.co', password: 'a brand new password' });
		expect(await (await svc.vault((await svc.resolve(again.cookie))!)).loadCredentials()).toEqual(SKYWARD);
	});

	it('changes the username, keeping the session and the data, and frees the old name', async () => {
		const { cookie } = await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: SKYWARD });
		const ctx = (await svc.resolve(cookie))!;
		const next = await svc.changeUsername(ctx, PW, '  New.Name ');
		expect(next.email).toBe('new.name');

		const after = (await svc.resolve(cookie))!;
		expect(after.user.email).toBe('new.name');
		expect(await (await svc.vault(after)).loadCredentials()).toEqual(SKYWARD);
		await rejects(svc.login({ username: 'a@b.co', password: PW }), 'invalid-credentials');
		const again = await svc.login({ username: 'NEW.name', password: PW });
		expect(await (await svc.vault((await svc.resolve(again.cookie))!)).loadCredentials()).toEqual(SKYWARD);

		await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: sky(2) });
	});

	it('refuses a username change with the wrong password, a taken, unchanged or invalid name', async () => {
		const { cookie } = await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: SKYWARD });
		await svc.signup({ username: 'taken.name', password: PW, tier: 1, skyward: sky(2) });
		const ctx = (await svc.resolve(cookie))!;
		await rejects(svc.changeUsername(ctx, 'wrong wrong wrong', 'fresh.name'), 'wrong-password');
		await rejects(svc.changeUsername(ctx, PW, 'Taken.Name'), 'username-taken');
		await rejects(svc.changeUsername(ctx, PW, ' A@B.co '), 'username-unchanged');
		await rejects(svc.changeUsername(ctx, PW, 'x'), 'bad-username');
		await rejects(svc.changeUsername(ctx, PW, 'has space'), 'bad-username');
		expect((await svc.resolve(cookie))!.user.email).toBe('a@b.co');
	});

	it('moves between tiers, rewrapping the key and keeping the data readable', async () => {
		const { cookie } = await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: SKYWARD });
		const ctx = (await svc.resolve(cookie))!;
		await rejects(svc.setTier(ctx, 'wrong wrong wrong', 2), 'wrong-password');

		const up = await svc.setTier(ctx, PW, 2);
		expect(up.tier).toBe(2);
		const ctx2 = (await svc.resolve((await svc.login({ username: 'a@b.co', password: PW })).cookie))!;
		expect(await (await svc.vault(ctx2)).loadCredentials()).toEqual(SKYWARD);
		expect(await (await svc.serverVault(up))!.loadCredentials()).toEqual(SKYWARD);

		const back = await svc.setTier(ctx2, PW, 1);
		expect(await svc.serverVault(back)).toBeNull();
		expect(await (await svc.vault(ctx2)).loadCredentials()).toEqual(SKYWARD);
	});

	it('updating the stored Skyward login must be the same student and must work', async () => {
		const { cookie } = await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: SKYWARD });
		const ctx = (await svc.resolve(cookie))!;
		await rejects(svc.updateSkyward(ctx, sky(2)), 'skyward-mismatch');
		await rejects(svc.updateSkyward(ctx, sky(1, 'bad')), 'skyward-rejected');
		await svc.updateSkyward(ctx, sky(1, 'fresh-password'));
		expect(await (await svc.vault(ctx)).loadCredentials()).toEqual(sky(1, 'fresh-password'));
	});

	it('keeps settings across sign-ins, they belong to the account and not the session', async () => {
		const { cookie } = await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: SKYWARD });
		await svc.putSettings((await svc.resolve(cookie))!, { autoCheck: false });
		const again = (await svc.resolve((await svc.login({ username: 'a@b.co', password: PW })).cookie))!;
		expect(await svc.getSettings(again)).toEqual({ autoCheck: false });
	});

	it('deleting an account removes every row that references it', async () => {
		svc = await make({ vapid: { ...(await generateVapidKeys()), subject: 'mailto:ops@example.com' } });
		const { cookie, user } = await svc.signup({ username: 'a@b.co', password: PW, tier: 2, skyward: SKYWARD });
		const ctx = (await svc.resolve(cookie))!;
		await (await svc.vault(ctx)).saveSnapshot({ version: 3 } as never);
		await svc.putSettings(ctx, { theme: 'dark' });
		await svc.addPush(ctx, { endpoint: 'https://push.example.net/x', p256dh: 'p', auth: 'a' });

		await rejects(svc.deleteAccount(ctx, 'wrong wrong wrong'), 'wrong-password');
		await svc.deleteAccount(ctx, PW);
		clock += 5 * 60_000;
		expect(await svc.purgeDeleted()).toBe(1);

		for (const t of ['users', 'user_keys', 'blobs', 'settings', 'sessions', 'audit_log', 'push_subscriptions', 'deletions']) {
			expect(await count(t, t === 'users' ? 'id = ?' : 'user_id = ?', [user.id])).toBe(0);
		}
		expect(await svc.resolve(cookie)).toBeNull();
		await svc.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: SKYWARD });
	});
});

describe('deleting is restorable for 5 minutes', () => {
	const MIN = 60_000;
	const signedIn = async (tier: 1 | 2 = 1, n = 1) => {
		const { cookie } = await svc.signup({ username: `user${n}`, password: PW, tier, skyward: sky(n) });
		return (await svc.resolve(cookie))!;
	};

	it('restores the same vault within the window, with a fresh session', async () => {
		const ctx = await signedIn();
		await (await svc.vault(ctx)).saveSnapshot({ version: 3 } as never);
		const { restore, until } = await svc.deleteAccount(ctx, PW);
		expect(until).toBe(clock + 5 * MIN);
		clock += 4 * MIN;
		const issued = (await svc.restore(restore))!;
		expect(issued.user.id).toBe(ctx.user.id);
		const again = (await svc.resolve(issued.cookie))!;
		expect(again.sessionId).not.toBe(ctx.sessionId);
		expect(await (await svc.vault(again)).loadSnapshot()).toEqual({ version: 3 });
		expect(await svc.restore(restore)).toBeNull();
		expect(await count('deletions')).toBe(0);
	});

	it('is gone for good after 5 minutes, and the purge removes it', async () => {
		const ctx = await signedIn();
		const { restore } = await svc.deleteAccount(ctx, PW);
		clock += 5 * MIN;
		expect(await svc.purgeDeleted()).toBe(1);
		expect(await svc.restore(restore)).toBeNull();
		expect(await count('users')).toBe(0);
	});

	it('purges lazily when a restore comes in after the window', async () => {
		const ctx = await signedIn();
		const { restore } = await svc.deleteAccount(ctx, PW);
		clock += 6 * MIN;
		expect(await svc.restore(restore)).toBeNull();
		expect(await count('users')).toBe(0);
	});

	it('keeps a deleted account out of login, sessions and background sync', async () => {
		const ctx = await signedIn(2);
		const { cookie } = await svc.login({ username: 'user1', password: PW });
		await svc.deleteAccount(ctx, PW);
		await rejects(svc.login({ username: 'user1', password: PW }), 'invalid-credentials');
		expect(await svc.resolve(cookie)).toBeNull();
		expect(await svc.listBackgroundUsers()).toEqual([]);
		expect(await svc.backgroundUser(ctx.user.id)).toBeNull();
		expect(await svc.backgroundCounts()).toEqual({ users: 0, withPush: 0 });
		expect(await svc.pushChanges(ctx.user.id, { events: [] } as unknown as ChangeSet)).toBe(0);
	});

	it('lets a new signup take the username and Skyward login during the window', async () => {
		const ctx = await signedIn();
		const { restore } = await svc.deleteAccount(ctx, PW);
		const next = await svc.signup({ username: 'user1', password: PW, tier: 1, skyward: sky(1) });
		expect(next.user.id).not.toBe(ctx.user.id);
		expect(await count('users', 'id = ?', [ctx.user.id])).toBe(0);
		expect(await svc.restore(restore)).toBeNull();
	});

	it('lets someone rename into a deleted username', async () => {
		const ctx = await signedIn(1, 1);
		const other = await signedIn(1, 2);
		await svc.deleteAccount(ctx, PW);
		expect((await svc.changeUsername(other, PW, 'user1')).email).toBe('user1');
		expect(await count('users')).toBe(1);
	});

	it('takes one farewell per token, only while restorable, without restoring', async () => {
		const ctx = await signedIn();
		const { restore } = await svc.deleteAccount(ctx, PW);
		expect(await svc.farewell(restore)).toBe(ctx.user.id);
		expect(await svc.farewell(restore)).toBeNull();
		expect(await svc.resolve((await svc.restore(restore))!.cookie)).not.toBeNull();

		const again = (await svc.resolve((await svc.login({ username: 'user1', password: PW })).cookie))!;
		const second = await svc.deleteAccount(again, PW);
		clock += 5 * MIN;
		expect(await svc.farewell(second.restore)).toBeNull();
	});

	it('rejects a wrong or malformed token', async () => {
		const ctx = await signedIn();
		const { restore } = await svc.deleteAccount(ctx, PW);
		expect(await svc.restore(toB64Url(new Uint8Array(32)))).toBeNull();
		expect(await svc.restore('not a token')).toBeNull();
		expect(await svc.restore('')).toBeNull();
		expect(await svc.farewell('x')).toBeNull();
		expect(await svc.restore(restore)).not.toBeNull();
	});
});

describe('browser-only login', () => {
	// skylight password equals the skyward one, the precondition for the setting
	const SAME = sky(1, PW);

	async function local(tier: 1 | 2 = 1) {
		const { cookie } = await svc.signup({ username: 'a@b.co', password: PW, tier, skyward: SAME });
		return (await svc.resolve(cookie))!;
	}

	it('removes the stored credential on enable, and puts it back on disable', async () => {
		const ctx = await local();
		expect(await svc.localLogin(ctx.user.id)).toBe(false);
		await svc.setLocalLogin(ctx, PW, SAME, true);
		expect(await svc.localLogin(ctx.user.id)).toBe(true);
		expect(await store.getBlob(ctx.user.id, 'credential')).toBeNull();
		expect(await count('audit_log', "event = 'local-login-on'")).toBe(1);

		await svc.setLocalLogin(ctx, PW, SAME, false);
		expect(await svc.localLogin(ctx.user.id)).toBe(false);
		expect(await (await svc.vault(ctx)).loadCredentials()).toEqual(SAME);
	});

	it('needs the right password, equal skyward and skylight passwords, and the same student', async () => {
		const ctx = await local();
		await rejects(svc.setLocalLogin(ctx, 'wrong wrong wrong', SAME, true), 'wrong-password');
		await rejects(svc.setLocalLogin(ctx, PW, sky(1, 'other-password'), true), 'password-mismatch');
		await rejects(svc.setLocalLogin(ctx, PW, sky(2, PW), true), 'skyward-mismatch');
		expect(await store.getBlob(ctx.user.id, 'credential')).not.toBeNull();
	});

	it('is tier 1 only', async () => {
		const ctx = await local(2);
		await rejects(svc.setLocalLogin(ctx, PW, SAME, true), 'tier-unavailable');
		expect(await store.getBlob(ctx.user.id, 'credential')).not.toBeNull();
	});

	it('refuses a password change, tier 2 and a stored login update until it is turned off', async () => {
		const ctx = await local();
		await svc.setLocalLogin(ctx, PW, SAME, true);
		await rejects(svc.changePassword(ctx, PW, 'another long password'), 'local-login');
		await rejects(svc.setTier(ctx, PW, 2), 'local-login');
		await rejects(svc.updateSkyward(ctx, SAME), 'local-login');

		await svc.setLocalLogin(ctx, PW, SAME, false);
		await svc.setTier(ctx, PW, 2);
	});

	it('matches only the student the account was made for', async () => {
		const ctx = await local();
		expect(await svc.matchesStudent(ctx.user, ' STUDENT1 ')).toBe(true);
		expect(await svc.matchesStudent(ctx.user, 'student2')).toBe(false);
	});

	it('syncs with supplied credentials when nothing is stored', async () => {
		const ctx = await local();
		await svc.setLocalLogin(ctx, PW, SAME, true);
		const vault = await svc.vault(ctx);
		await rejects(syncIntoVault(vault), 'skyward-required');

		// the sign-in starts, so the supplied login got past the stored-credential check
		const f = vi.fn(async () => {
			throw new TypeError('offline');
		});
		vi.stubGlobal('fetch', f);
		try {
			await expect(syncIntoVault(vault, undefined, undefined, { credentials: SAME })).rejects.toMatchObject({ name: 'SkywardError' });
			expect(f).toHaveBeenCalled();
		} finally {
			vi.unstubAllGlobals();
		}
		expect(await store.getBlob(ctx.user.id, 'credential')).toBeNull();
	});
});

describe('device-only grades', () => {
	async function acct(tier: 1 | 2 = 1) {
		const { cookie } = await svc.signup({ username: 'a@b.co', password: PW, tier, skyward: SKYWARD });
		return (await svc.resolve(cookie))!;
	}
	const blobs = (id: string) => Promise.all((['snapshot', 'activity', 'checkpoint'] as const).map((k) => store.getBlob(id, k)));

	it('deletes the stored grades, activity and checkpoint on enable, and keeps other settings', async () => {
		const ctx = await acct();
		const vault = await svc.vault(ctx);
		await vault.saveSnapshot({ version: 3 } as never);
		await vault.appendActivity({ at: '2026-09-19T12:00:00Z', gpaBefore: null, gpaAfter: null, events: [] });
		await vault.saveCheckpoint({ skyward: null, usedAt: clock, classlink: null });
		await svc.putSettings(ctx, { theme: 'dark', notify: { message: false } });

		await svc.setNoStore(ctx, PW, true);
		expect(await svc.noStore(ctx.user.id)).toBe(true);
		expect(await blobs(ctx.user.id)).toEqual([null, null, null]);
		expect(await svc.getSettings(ctx)).toEqual({ theme: 'dark', notify: { message: false }, noStore: true });
		expect(await store.getBlob(ctx.user.id, 'credential')).not.toBeNull();
		expect(await count('audit_log', "event = 'no-store-on'")).toBe(1);
	});

	it('needs the right password and a tier 1 account', async () => {
		const ctx = await acct();
		await rejects(svc.setNoStore(ctx, 'wrong wrong wrong', true), 'wrong-password');
		expect(await svc.noStore(ctx.user.id)).toBe(false);

		const t2 = (await svc.resolve((await svc.signup({ username: 'b@b.co', password: PW, tier: 2, skyward: sky(2) })).cookie))!;
		await rejects(svc.setNoStore(t2, PW, true), 'tier-unavailable');
		expect(await svc.noStore(t2.user.id)).toBe(false);
	});

	it('refuses tier 2 while on, and turning it off clears the flag', async () => {
		const ctx = await acct();
		await svc.putSettings(ctx, { theme: 'dark' });
		await svc.setNoStore(ctx, PW, true);
		await rejects(svc.setTier(ctx, PW, 2), 'no-store');

		await svc.setNoStore(ctx, PW, false);
		expect(await svc.noStore(ctx.user.id)).toBe(false);
		expect(await svc.getSettings(ctx)).toEqual({ theme: 'dark' });
		expect(await count('audit_log', "event = 'no-store-off'")).toBe(1);
		await svc.setTier(ctx, PW, 2);
	});

	it('syncs without reading or writing any grade blob', async () => {
		const ctx = await acct();
		await svc.setNoStore(ctx, PW, true);
		const vault = await svc.vault(ctx);
		const touched: string[] = [];
		const get = store.getBlob.bind(store);
		const put = store.putBlob.bind(store);
		store.getBlob = (id, k) => (touched.push(`get:${k}`), get(id, k));
		store.putBlob = (id, k, ct, at) => (touched.push(`put:${k}`), put(id, k, ct, at));

		const f = vi.fn(async () => {
			throw new TypeError('offline');
		});
		vi.stubGlobal('fetch', f);
		try {
			const opts = { store: false as const, previous: null, checkpoint: 'stored' as const };
			await expect(syncIntoVault(vault, undefined, undefined, opts)).rejects.toMatchObject({ name: 'SkywardError' });
			expect(f).toHaveBeenCalled();
		} finally {
			vi.unstubAllGlobals();
		}
		expect(touched).toEqual(['get:credential']);
		expect(await blobs(ctx.user.id)).toEqual([null, null, null]);
	});
});

describe('web push (service level)', () => {
	async function withPush(fetchImpl: typeof fetch) {
		const keys = await generateVapidKeys();
		const vapid: VapidConfig = { ...keys, subject: 'mailto:ops@example.com' };
		return make({ vapid, fetch: fetchImpl });
	}
	const browserSub = async (endpoint: string) => {
		const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
		return {
			endpoint,
			p256dh: toB64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
			auth: toB64Url(crypto.getRandomValues(new Uint8Array(16)))
		};
	};
	const changeSet = (): ChangeSet => ({
		at: '2026-09-19T12:00:00Z',
		gpaBefore: null,
		gpaAfter: null,
		events: [{ type: 'missing', courseId: '1', course: 'CALCULUS BC AP', before: 0, after: 2 }]
	});

	it('only tier 2 accounts can subscribe, and only when the server has push keys', async () => {
		const s = await withPush((async () => new Response(null, { status: 201 })) as unknown as typeof fetch);
		const t2 = (await s.resolve((await s.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: sky(1) })).cookie))!;
		await rejects(s.addPush(t2, await browserSub('https://push.example.net/a')), 'tier-unavailable');

		const t3 = (await s.resolve((await s.signup({ username: 'b@b.co', password: PW, tier: 2, skyward: sky(2) })).cookie))!;
		await s.addPush(t3, await browserSub('https://push.example.net/b'));
		expect(await s.pushSubscriptionCount(t3)).toBe(1);

		const noKeys = await make();
		const t3b = (await noKeys.resolve((await noKeys.signup({ username: 'c@b.co', password: PW, tier: 2, skyward: sky(3) })).cookie))!;
		await rejects(noKeys.addPush(t3b, await browserSub('https://push.example.net/c')), 'tier-unavailable');
		expect(noKeys.pushPublicKey).toBeNull();
		expect(s.pushPublicKey).toMatch(/^[\w-]{87}$/);
	});

	it('keeps at most ten devices per account, dropping the oldest', async () => {
		const s = await withPush((async () => new Response(null, { status: 201 })) as unknown as typeof fetch);
		const ctx = (await s.resolve((await s.signup({ username: 'a@b.co', password: PW, tier: 2, skyward: SKYWARD })).cookie))!;
		for (let i = 0; i < 12; i++) {
			clock += 1000;
			await s.addPush(ctx, await browserSub(`https://push.example.net/d${i}`));
		}
		const left = (await store.listPushSubscriptions(ctx.user.id)).map((x) => x.endpoint);
		expect(left).toHaveLength(10);
		expect(left).not.toContain('https://push.example.net/d0');
		expect(left).not.toContain('https://push.example.net/d1');
		expect(left).toContain('https://push.example.net/d11');

		clock += 1000;
		await s.addPush(ctx, await browserSub('https://push.example.net/d2'));
		expect(await s.pushSubscriptionCount(ctx)).toBe(10);
		expect((await store.listPushSubscriptions(ctx.user.id)).map((x) => x.endpoint)).toContain('https://push.example.net/d3');
	});

	it('sends each device an encrypted message, and deletes subscriptions the push service says are gone', async () => {
		const posted: { url: string; body: Uint8Array }[] = [];
		const s = await withPush((async (url: string, init: RequestInit) => {
			posted.push({ url, body: init.body as Uint8Array });
			return new Response(null, { status: url.endsWith('/dead') ? 410 : 201 });
		}) as unknown as typeof fetch);
		const ctx = (await s.resolve((await s.signup({ username: 'a@b.co', password: PW, tier: 2, skyward: SKYWARD })).cookie))!;
		await s.addPush(ctx, await browserSub('https://push.example.net/phone'));
		await s.addPush(ctx, await browserSub('https://push.example.net/dead'));
		expect(await s.pushSubscriptionCount(ctx)).toBe(2);

		const delivered = await s.pushChanges(ctx.user.id, changeSet());
		expect(delivered).toBe(1);
		expect(posted.map((p) => p.url).sort()).toEqual(['https://push.example.net/dead', 'https://push.example.net/phone']);
		expect(new TextDecoder().decode(posted[0]!.body)).not.toContain('CALCULUS');
		expect(await s.pushSubscriptionCount(ctx)).toBe(1);
	});

	it('reports what a test push did per device, pruning gone ones and keeping refused ones', async () => {
		const s = await withPush((async (url: string) => new Response(null, { status: url.endsWith('/dead') ? 410 : 403 })) as unknown as typeof fetch);
		const ctx = (await s.resolve((await s.signup({ username: 'a@b.co', password: PW, tier: 2, skyward: SKYWARD })).cookie))!;
		expect(await s.pushTest(ctx)).toEqual({ tried: 0, delivered: 0, removed: 0, rejected: [] });
		await s.addPush(ctx, await browserSub('https://push.example.net/stale'));
		await s.addPush(ctx, await browserSub('https://push.example.net/dead'));
		expect(await s.pushTest(ctx)).toEqual({ tried: 2, delivered: 0, removed: 1, rejected: [403] });
		expect(await s.pushSubscriptionCount(ctx)).toBe(1);
	});

	it('pushes nothing for a kind the user switched off in settings', async () => {
		let posts = 0;
		const s = await withPush((async () => {
			posts++;
			return new Response(null, { status: 201 });
		}) as unknown as typeof fetch);
		const ctx = (await s.resolve((await s.signup({ username: 'a@b.co', password: PW, tier: 2, skyward: SKYWARD })).cookie))!;
		await s.addPush(ctx, await browserSub('https://push.example.net/phone'));
		await s.putSettings(ctx, { notify: { message: false } });
		const msg: ChangeSet = {
			...changeSet(),
			events: [{ type: 'message', messages: [{ id: '1', from: 'Ms. Lane', subject: 'Hi', at: null, highPriority: false }] }]
		};
		expect(await s.pushChanges(ctx.user.id, msg)).toBe(0);
		expect(posts).toBe(0);
		expect(await s.pushChanges(ctx.user.id, { ...msg, events: [...msg.events, ...changeSet().events] })).toBe(1);
		expect(posts).toBe(1);
	});

	it("a failing push service never throws into the caller, and nobody can unsubscribe someone else's device", async () => {
		const s = await withPush((async () => {
			throw new Error('network down');
		}) as unknown as typeof fetch);
		const a = (await s.resolve((await s.signup({ username: 'a@b.co', password: PW, tier: 2, skyward: sky(1) })).cookie))!;
		const b = (await s.resolve((await s.signup({ username: 'b@b.co', password: PW, tier: 2, skyward: sky(2) })).cookie))!;
		await s.addPush(a, await browserSub('https://push.example.net/a'));
		expect(await s.pushChanges(a.user.id, changeSet())).toBe(0);
		expect(await s.pushSubscriptionCount(a)).toBe(1);

		await s.removePush(b, 'https://push.example.net/a');
		expect(await s.pushSubscriptionCount(a)).toBe(1);
		await s.removePush(a, 'https://push.example.net/a');
		expect(await s.pushSubscriptionCount(a)).toBe(0);
	});

	it('lists devices by label without endpoints, removes one by id only for its owner, and drops tier 2 with the last one', async () => {
		const s = await withPush((async () => new Response(null, { status: 201 })) as unknown as typeof fetch);
		const a = (await s.resolve((await s.signup({ username: 'a@b.co', password: PW, tier: 2, skyward: sky(1) })).cookie))!;
		const b = (await s.resolve((await s.signup({ username: 'b@b.co', password: PW, tier: 2, skyward: sky(2) })).cookie))!;
		const phone =
			'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
		await s.addPush(a, await browserSub('https://push.example.net/phone'), phone);
		await s.addPush(a, await browserSub('https://push.example.net/laptop'));

		const list = await s.listPushDevices(a, 'https://push.example.net/laptop');
		expect(list.map((d) => [d.label, d.thisDevice])).toEqual([
			['Safari on iPhone', false],
			['Unknown device', true]
		]);
		expect(JSON.stringify(list)).not.toContain('push.example.net');

		expect(await s.removePushDevice(b, list[0]!.id)).toBe(false);
		expect(await s.pushSubscriptionCount(a)).toBe(2);
		expect(await s.removePushDevice(a, 'nope')).toBe(false);
		expect(await s.removePushDevice(a, list[0]!.id)).toBe(true);
		expect(await s.removePushDevice(a, list[1]!.id)).toBe(true);
		expect(await s.listPushDevices(a, null)).toEqual([]);
		expect((await s.login({ username: 'a@b.co', password: PW })).user.tier).toBe(1);
	});

	it('leaving tier 2 removes push subscriptions', async () => {
		const s = await withPush((async () => new Response(null, { status: 201 })) as unknown as typeof fetch);
		const ctx = (await s.resolve((await s.signup({ username: 'a@b.co', password: PW, tier: 2, skyward: SKYWARD })).cookie))!;
		await s.addPush(ctx, await browserSub('https://push.example.net/a'));
		await s.setTier(ctx, PW, 1);
		expect(await count('push_subscriptions')).toBe(0);
	});
});

describe('background sync -> push', () => {
	const vapidOf = async () => ({ ...(await generateVapidKeys()), subject: 'mailto:ops@example.com' });
	const change = (): ChangeSet => ({
		at: '2026-09-19T12:00:00Z',
		gpaBefore: null,
		gpaAfter: null,
		events: [{ type: 'missing', courseId: '1', course: 'CALCULUS BC AP', before: 0, after: 1 }]
	});

	it('saves the change, and pushes it to every tier-2 device, without any user signed in', async () => {
		const posts: string[] = [];
		const s = await make({
			vapid: await vapidOf(),
			fetch: (async (url: string) => {
				posts.push(url);
				return new Response(null, { status: 201 });
			}) as unknown as typeof fetch
		});
		const t3 = await s.signup({ username: 'a@b.co', password: PW, tier: 2, skyward: sky(1) });
		await s.signup({ username: 'b@b.co', password: PW, tier: 1, skyward: sky(2) });
		const ctx = (await s.resolve(t3.cookie))!;
		const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
		await s.addPush(ctx, {
			endpoint: 'https://fcm.googleapis.com/fcm/send/device',
			p256dh: toB64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))),
			auth: toB64Url(crypto.getRandomValues(new Uint8Array(16)))
		});

		let syncs = 0;
		const summary = await runBackgroundSync(s, {
			sync: async (vault) => {
				syncs++;
				await vault.appendActivity(change());
				return { snapshot: { version: 3 } as never, changes: change() };
			}
		});
		expect(summary).toEqual({ users: 1, synced: 1, changed: 1, pushed: 1, failed: 0 });
		expect(syncs).toBe(1);
		expect(posts).toEqual(['https://fcm.googleapis.com/fcm/send/device']);
		expect((await (await s.vault(ctx)).loadActivity()).length).toBe(1);
	});

	it('does not push when nothing changed, and one failing user does not stop the others', async () => {
		let posted = 0;
		const s = await make({ vapid: await vapidOf(), fetch: (async () => { posted++; return new Response(null, { status: 201 }); }) as unknown as typeof fetch });
		await s.signup({ username: 'a@b.co', password: PW, tier: 2, skyward: sky(1) });
		await s.signup({ username: 'b@b.co', password: PW, tier: 2, skyward: sky(2) });
		let n = 0;
		const summary = await runBackgroundSync(s, {
			sync: async () => {
				if (n++ === 0) throw new Error('skyward down');
				return { snapshot: { version: 3 } as never, changes: null };
			}
		});
		expect(summary).toEqual({ users: 2, synced: 1, changed: 0, pushed: 0, failed: 1, errors: { error: 1 } });
		expect(posted).toBe(0);
		expect(await count('audit_log', "event LIKE 'bg-sync-failed%'")).toBe(1);
	});

	it('loads one user for a single sync, without listing everyone', async () => {
		const s = await make();
		const { user } = await s.signup({ username: 'a@b.co', password: PW, tier: 2, skyward: sky(1) });
		await s.signup({ username: 'b@b.co', password: PW, tier: 2, skyward: sky(2) });
		const listed: number[] = [];
		const real = store.listUsersByTier.bind(store);
		store.listUsersByTier = (tier) => (listed.push(tier), real(tier));
		let syncs = 0;
		const summary = await runBackgroundSync(s, {
			only: [user.id],
			limit: 1,
			sync: async () => (syncs++, { snapshot: { version: 3 } as never, changes: null })
		});
		expect(summary).toMatchObject({ users: 1, synced: 1, failed: 0 });
		expect(syncs).toBe(1);
		expect(listed).toEqual([]);
	});

	it('skips a single sync for a user who downgraded or was deleted', async () => {
		const s = await make();
		const { user } = await s.signup({ username: 'a@b.co', password: PW, tier: 1, skyward: sky(1) });
		let syncs = 0;
		const sync = async () => (syncs++, { snapshot: { version: 3 } as never, changes: null });
		for (const id of [user.id, 'nobody']) {
			expect(await runBackgroundSync(s, { only: [id], limit: 1, sync })).toEqual({ users: 0, synced: 0, changed: 0, pushed: 0, failed: 0 });
		}
		expect(syncs).toBe(0);
		expect(await count('audit_log', "event LIKE 'bg-sync-failed%'")).toBe(0);
	});

	it('still counts a tier-2 user with no server key as failed on a single sync', async () => {
		const s = await make();
		const { user } = await s.signup({ username: 'a@b.co', password: PW, tier: 2, skyward: sky(1) });
		await db.run('UPDATE user_keys SET wrap_srv = NULL WHERE user_id = ?', [user.id]);
		expect(await runBackgroundSync(s, { only: [user.id], limit: 1 })).toMatchObject({ users: 1, failed: 1 });
	});

	it('lists tier-2 users oldest account first without reading blobs', async () => {
		const s = await make();
		await s.signup({ username: 'a@b.co', password: PW, tier: 2, skyward: sky(1) });
		clock += DAY;
		await s.signup({ username: 'b@b.co', password: PW, tier: 2, skyward: sky(2) });
		await s.signup({ username: 'c@b.co', password: PW, tier: 1, skyward: sky(3) });
		let blobs = 0;
		const real = store.getBlob.bind(store);
		store.getBlob = (...args) => (blobs++, real(...args));
		expect((await s.listBackgroundUsersUnsorted()).map((u) => u.email)).toEqual(['a@b.co', 'b@b.co']);
		expect(blobs).toBe(0);
	});

	it('serves the tier list from the index, with no sort step', async () => {
		await make();
		const plan = await db.all<{ detail: string }>('EXPLAIN QUERY PLAN SELECT * FROM users WHERE tier = ? ORDER BY created_at', [2]);
		expect(plan.map((p) => p.detail).join()).toContain('users_tier_created');
		expect(plan.map((p) => p.detail).join()).not.toContain('TEMP B-TREE');
	});

	it('a push failure never fails the sync that found the change', async () => {
		const s = await make({ vapid: await vapidOf(), fetch: (async () => { throw new Error('push service down'); }) as unknown as typeof fetch });
		const t3 = await s.signup({ username: 'a@b.co', password: PW, tier: 2, skyward: SKYWARD });
		const ctx = (await s.resolve(t3.cookie))!;
		const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
		await s.addPush(ctx, { endpoint: 'https://fcm.googleapis.com/x', p256dh: toB64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))), auth: toB64Url(crypto.getRandomValues(new Uint8Array(16))) });
		const summary = await runBackgroundSync(s, { sync: async () => ({ snapshot: { version: 3 } as never, changes: change() }) });
		expect(summary).toMatchObject({ synced: 1, changed: 1, pushed: 0, failed: 0 });
	});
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
