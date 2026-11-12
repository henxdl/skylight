// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { beforeEach, describe, expect, it } from 'vitest';
import { EmailTakenError, SkywardTakenError, type KeyRecord, type UserRecord } from '@skylight/ports';
import { SqlAccountStore } from '@skylight/adapter-sql';
import { NodeSqliteDriver } from './index.js';

const user = (n: number, over: Partial<UserRecord> = {}): UserRecord => ({
	id: `u${n}`, email: `user${n}`, skywardHash: `hash${n}`, salt: 's', verifier: 'v', iterations: 1000, tier: 1, createdAt: 1000 + n, ...over
});
const keys = (n: number): KeyRecord => ({ userId: `u${n}`, wrapUser: 'wu', wrapSrv: null });

let store: SqlAccountStore;
beforeEach(async () => {
	store = new SqlAccountStore(new NodeSqliteDriver(':memory:'));
	await store.migrate();
});

describe('SqlAccountStore on sqlite', () => {
	it('creates a user with its keys and finds it by id, username and Skyward hash', async () => {
		await store.createUser(user(1), keys(1));
		expect((await store.getUser('u1'))?.email).toBe('user1');
		expect((await store.findUserByEmail('user1'))?.id).toBe('u1');
		expect((await store.findUserBySkywardHash('hash1'))?.id).toBe('u1');
		expect(await store.getKeys('u1')).toEqual(keys(1));
		expect(await store.getUser('nobody')).toBeNull();
	});

	it('refuses a second account with the same username or Skyward hash', async () => {
		await store.createUser(user(1), keys(1));
		await expect(store.createUser(user(2, { email: 'user1' }), keys(2))).rejects.toBeInstanceOf(EmailTakenError);
		await expect(store.createUser(user(3, { skywardHash: 'hash1' }), keys(3))).rejects.toBeInstanceOf(SkywardTakenError);
		expect(await store.getUser('u2')).toBeNull();
	});

	it('renames a user, and refuses a name another account holds', async () => {
		await store.createUser(user(1), keys(1));
		await store.createUser(user(2), keys(2));
		await store.updateUsername('u1', 'renamed');
		expect((await store.findUserByEmail('renamed'))?.id).toBe('u1');
		expect(await store.findUserByEmail('user1')).toBeNull();
		await expect(store.updateUsername('u2', 'renamed')).rejects.toBeInstanceOf(EmailTakenError);
	});

	it('keeps one blob per user and kind, overwriting on put', async () => {
		await store.createUser(user(1), keys(1));
		await store.putBlob('u1', 'snapshot', 'one', 10);
		await store.putBlob('u1', 'snapshot', 'two', 20);
		expect(await store.getBlob('u1', 'snapshot')).toEqual({ ciphertext: 'two', updatedAt: 20 });
		await store.deleteBlob('u1', 'snapshot');
		expect(await store.getBlob('u1', 'snapshot')).toBeNull();
	});

	it('extends a live session but never brings a revoked one back', async () => {
		await store.createUser(user(1), keys(1));
		for (const id of ['a', 'b']) await store.createSession({ id, userId: 'u1', expiresAt: 5000, revoked: false });
		await store.revokeSession('b');
		await store.extendSession('a', 9000);
		await store.extendSession('b', 9000);
		expect(await store.getSession('a')).toMatchObject({ expiresAt: 9000, revoked: false });
		expect(await store.getSession('b')).toMatchObject({ expiresAt: 5000, revoked: true });
	});

	it('counts tier-2 users and those of them with a push subscription', async () => {
		await store.createUser(user(1, { tier: 2 }), keys(1));
		await store.createUser(user(2, { tier: 2 }), keys(2));
		await store.createUser(user(3), keys(3));
		for (const endpoint of ['e1', 'e2']) await store.addPushSubscription('u1', { endpoint, p256dh: 'p', auth: 'a', label: 'Chrome on Android', createdAt: 1 });
		expect(await store.countBackground()).toEqual({ users: 2, withPush: 1 });
	});

	it('keeps a label per push subscription and only removes one for its own user', async () => {
		for (const n of [1, 2]) await store.createUser(user(n, { tier: 2 }), keys(n));
		await store.addPushSubscription('u1', { endpoint: 'e1', p256dh: 'p', auth: 'a', label: 'Safari on iPhone', createdAt: 2 });
		await store.addPushSubscription('u1', { endpoint: 'e2', p256dh: 'p', auth: 'a', label: 'Edge on Windows', createdAt: 1 });
		expect((await store.listPushSubscriptions('u1')).map((s) => [s.endpoint, s.label])).toEqual([
			['e2', 'Edge on Windows'],
			['e1', 'Safari on iPhone']
		]);
		await store.removePushSubscription('u2', 'e1');
		expect(await store.listPushSubscriptions('u1')).toHaveLength(2);
		await store.removePushSubscription('u1', 'e1');
		expect((await store.listPushSubscriptions('u1')).map((s) => s.endpoint)).toEqual(['e2']);
	});

	it('reads subscriptions saved before labels existed as an unknown device', async () => {
		const db = new NodeSqliteDriver(':memory:');
		const s = new SqlAccountStore(db);
		await s.migrate();
		await s.createUser(user(1, { tier: 2 }), keys(1));
		await db.run('INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?)', ['old', 'u1', 'p', 'a', 1]);
		await s.migrate();
		expect((await s.listPushSubscriptions('u1'))[0]?.label).toBe('Unknown device');
	});

	it('counts accounts per saved theme, with never-set ones under the empty id', async () => {
		for (const n of [1, 2, 3, 4]) await store.createUser(user(n), keys(n));
		await store.putSettings('u1', { theme: 'rose' });
		await store.putSettings('u2', { theme: 'rose', notify: {} });
		await store.putSettings('u3', { notify: {} });
		expect(await store.countThemes()).toEqual([{ theme: 'rose', n: 2 }, { theme: '', n: 2 }]);
	});

	it('revokes sessions one at a time or all at once', async () => {
		await store.createUser(user(1), keys(1));
		for (const id of ['a', 'b']) await store.createSession({ id, userId: 'u1', expiresAt: 5000, revoked: false });
		await store.revokeSession('a');
		expect((await store.getSession('a'))?.revoked).toBe(true);
		expect((await store.getSession('b'))?.revoked).toBe(false);
		await store.revokeUserSessions('u1');
		expect((await store.getSession('b'))?.revoked).toBe(true);
	});

	it('takes a user and everything under it away in deleteUser', async () => {
		await store.createUser(user(1), keys(1));
		await store.putBlob('u1', 'credential', 'x', 1);
		await store.createSession({ id: 'a', userId: 'u1', expiresAt: 5000, revoked: false });
		await store.deleteUser('u1');
		expect(await store.getUser('u1')).toBeNull();
		expect(await store.getKeys('u1')).toBeNull();
		expect(await store.getBlob('u1', 'credential')).toBeNull();
		expect(await store.getSession('a')).toBeNull();
	});
});
