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
	it('reads image meta for more entries than d1 allows parameters in one query (admin list of 200)', async () => {
		const ids = Array.from({ length: 150 }, (_, i) => `f${i}`);
		for (const id of ids) await store.insert(rec({ id }));
		await store.insertImages('f0', [{ mime: 'image/png', data: 'a' }]);
		await store.insertImages('f149', [{ mime: 'image/png', data: 'b' }]);
		let most = 0;
		const all = db.all.bind(db);
		db.all = (sql, params = []) => {
			most = Math.max(most, params.length);
			return all(sql, params);
		};
		const meta = await store.imageMeta(ids);
		expect(meta.map((m) => m.feedbackId).sort()).toEqual(['f0', 'f149']);
		expect(most).toBeLessThanOrEqual(100);
	});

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

	it('still reads a legacy guest row with its skyward username', async () => {
		await store.insert(rec({ id: 'g1', createdAt: 1 }));
		await db.run('INSERT INTO feedback_guests (feedback_id, guest_name) VALUES (?, ?)', ['g1', 's123456']);
		expect((await store.get('g1'))?.guestName).toBe('s123456');
		expect((await store.list(10)).find((r) => r.id === 'g1')?.guestName).toBe('s123456');
		await store.remove('g1');
		expect(await store.get('g1')).toBeNull();
	});

	it('migrates twice without complaint', async () => {
		await store.migrate();
		await store.insert(rec({ id: 'again' }));
		expect((await store.get('again'))?.id).toBe('again');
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
