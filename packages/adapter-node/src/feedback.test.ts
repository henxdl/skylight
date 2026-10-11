import { beforeEach, describe, expect, it } from 'vitest';
import { SqlAccountStore, SqlFeedbackStore } from '@skylight/adapter-sql';
import type { FeedbackRecord, UserRecord } from '@skylight/ports';
import { NodeSqliteDriver } from './index.js';

let db: NodeSqliteDriver;
let accounts: SqlAccountStore;
let store: SqlFeedbackStore;

// rows come back with a reply field, null until one is written
type Fb = Omit<FeedbackRecord, 'reply'>;
const row = (r: Fb): FeedbackRecord => ({ ...r, reply: null });

const rec = (over: Partial<Fb> & { id: string }): Fb => ({
	userId: null,
	guestName: null,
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
			row(rec({ id: 'b', createdAt: 3_000, category: 'bug', message: 'crash' }))
		);
	});

	it('stores no user id for a legacy guest entry', async () => {
		await store.insert(rec({ id: 'anon', userId: null }));
		expect(await store.get('anon')).toMatchObject({ userId: null, guestName: null });
	});

	it('stores a guest entry under its skyward username and lists replies for that guest only', async () => {
		await store.insert(rec({ id: 'g1', guestName: 's123456', createdAt: 1 }));
		await store.insert(rec({ id: 'g2', guestName: 's123456', createdAt: 2 }));
		await store.insert(rec({ id: 'g3', guestName: 's654321', createdAt: 3 }));
		expect(await store.get('g1')).toEqual(row(rec({ id: 'g1', guestName: 's123456', createdAt: 1 })));
		await store.setReply('g1', 'thanks', 10);
		await store.setReply('g3', 'other guest', 11);
		expect((await store.repliesForGuest('s123456')).map((r) => r.id)).toEqual(['g1']);
		expect((await store.list(10)).find((r) => r.id === 'g2')?.guestName).toBe('s123456');
		await store.remove('g1');
		expect(await store.repliesForGuest('s123456')).toEqual([]);
	});

	it('migrates twice without complaint', async () => {
		await store.migrate();
		await store.insert(rec({ id: 'again', guestName: 's1' }));
		expect((await store.get('again'))?.guestName).toBe('s1');
	});

	it('stores the account id for an identified entry', async () => {
		await accounts.createUser(user('u1'), { userId: 'u1', wrapUser: 'w', wrapSrv: null });
		await store.insert(rec({ id: 'named', userId: 'u1' }));
		expect((await store.get('named'))?.userId).toBe('u1');
	});

	it('drops the sender when its account is deleted, instead of losing the message', async () => {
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

	it('stores a reply, edits reset it to unseen, and remove takes it along', async () => {
		await accounts.createUser(user('u3'), { userId: 'u3', wrapUser: 'w', wrapSrv: null });
		await store.insert(rec({ id: 'r1', userId: 'u3', createdAt: 1 }));
		await store.insert(rec({ id: 'r2', userId: 'u3', createdAt: 2 }));
		await store.setReply('r1', 'first', 10);
		await store.markReplySeen('r1', 11);
		expect((await store.get('r1'))?.reply).toEqual({ text: 'first', at: 10, seenAt: 11 });
		await store.setReply('r1', 'edited', 12);
		expect((await store.get('r1'))?.reply).toEqual({ text: 'edited', at: 12, seenAt: null });
		await store.setReply('r2', 'later', 20);
		expect((await store.repliesFor('u3')).map((r) => r.id)).toEqual(['r2', 'r1']);
		await store.remove('r1');
		expect((await store.repliesFor('u3')).map((r) => r.id)).toEqual(['r2']);
	});

	it('rejects an unknown category at the database level', async () => {
		await expect(
			store.insert({ ...rec({ id: 'bad' }), category: 'praise' as 'bug' })
		).rejects.toThrow();
	});
});
