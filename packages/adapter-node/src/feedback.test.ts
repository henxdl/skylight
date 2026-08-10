import { beforeEach, describe, expect, it } from 'vitest';
import { SqlAccountStore, SqlFeedbackStore } from '@skylight/adapter-sql';
import type { FeedbackRecord, UserRecord } from '@skylight/ports';
import { NodeSqliteDriver } from './index.js';

let db: NodeSqliteDriver;
let accounts: SqlAccountStore;
let store: SqlFeedbackStore;

const rec = (over: Partial<FeedbackRecord> & { id: string }): FeedbackRecord => ({
	userId: null,
	category: 'idea',
	message: 'hello',
	status: 'new',
	createdAt: 1_000,
	...over
});

const user = (id: string): UserRecord => ({
	id,
	email: `${id}@example.test`,
	skywardHash: `hash-${id}`,
	salt: 's',
	verifier: 'v',
	iterations: 1,
	tier: 1,
	createdAt: 1
});

beforeEach(async () => {
	db = new NodeSqliteDriver(':memory:');
	// accounts first so feedback.user_id has a users table to reference
	accounts = new SqlAccountStore(db);
	await accounts.migrate();
	store = new SqlFeedbackStore(db);
	await store.migrate();
});

describe('SqlFeedbackStore', () => {
	it('lists newest first and keeps the stored fields', async () => {
		await store.insert(rec({ id: 'a', createdAt: 1_000 }));
		await store.insert(rec({ id: 'b', createdAt: 3_000, category: 'bug', message: 'crash' }));
		await store.insert(rec({ id: 'c', createdAt: 2_000 }));
		expect((await store.list(10)).map((r) => r.id)).toEqual(['b', 'c', 'a']);
		expect(await store.get('b')).toEqual(
			rec({ id: 'b', createdAt: 3_000, category: 'bug', message: 'crash' })
		);
	});

	it('stores no user id for an anonymous entry', async () => {
		await store.insert(rec({ id: 'anon', userId: null }));
		expect((await store.get('anon'))?.userId).toBeNull();
	});

	it('stores the account id for an identified entry', async () => {
		await accounts.createUser(user('u1'), { userId: 'u1', wrapUser: 'w', wrapSrv: null });
		await store.insert(rec({ id: 'named', userId: 'u1' }));
		expect((await store.get('named'))?.userId).toBe('u1');
	});

	it('turns an identified entry anonymous when its account is deleted, instead of losing the message', async () => {
		await accounts.createUser(user('u2'), { userId: 'u2', wrapUser: 'w', wrapSrv: null });
		await store.insert(rec({ id: 'gone', userId: 'u2', message: 'keep me' }));
		await accounts.deleteUser('u2');
		const r = await store.get('gone');
		expect(r?.userId).toBeNull();
		expect(r?.message).toBe('keep me');
	});

	it('changes status and removes one item', async () => {
		await store.insert(rec({ id: 'x' }));
		await store.insert(rec({ id: 'y' }));
		await store.setStatus('x', 'resolved');
		expect((await store.get('x'))?.status).toBe('resolved');
		await store.remove('x');
		expect(await store.get('x')).toBeNull();
		expect((await store.list(10)).map((r) => r.id)).toEqual(['y']);
	});

	it('rejects an unknown category at the database level', async () => {
		await expect(
			store.insert({ ...rec({ id: 'bad' }), category: 'praise' as 'bug' })
		).rejects.toThrow();
	});
});
