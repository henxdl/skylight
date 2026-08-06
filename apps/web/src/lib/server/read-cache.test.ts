import { describe, expect, it } from 'vitest';
import type { AccountStore, KeyRecord, UserRecord } from '@skylight/ports';
import { cachedStore, type CacheKv } from './read-cache';

const USER: UserRecord = {
	id: 'u1',
	email: 'sam',
	skywardHash: 'h',
	salt: 's',
	verifier: 'v',
	iterations: 1,
	tier: 1,
	createdAt: 0
};
const KEYS: KeyRecord = { userId: 'u1', wrapUser: 'w', wrapSrv: null };

// counts what reaches the database, only the methods the cache cares about are real
function fakeStore() {
	const calls: string[] = [];
	let user: UserRecord | null = USER;
	const store = {
		async getUser(id: string) {
			calls.push(`getUser:${id}`);
			return user && user.id === id ? user : null;
		},
		async getKeys(id: string) {
			calls.push(`getKeys:${id}`);
			return { ...KEYS, userId: id };
		},
		async getSettings(id: string) {
			calls.push(`getSettings:${id}`);
			return { autoCheck: true };
		},
		async getSession(id: string) {
			calls.push(`getSession:${id}`);
			return null;
		},
		async setTier(id: string, tier: 1 | 2) {
			calls.push(`setTier:${id}`);
			if (user) user = { ...user, tier };
		},
		async updateAuth() {},
		async resetAccount() {},
		async putSettings() {},
		async deleteUser() {}
	} as unknown as AccountStore;
	return { store, calls };
}

function fakeKv(): CacheKv & { data: Map<string, string> } {
	const data = new Map<string, string>();
	return {
		data,
		async get(key) {
			return data.get(key) ?? null;
		},
		async put(key, value) {
			data.set(key, value);
		},
		async delete(key) {
			data.delete(key);
		}
	};
}

describe('cachedStore', () => {
	it('serves a second read from kv without touching the database', async () => {
		const { store, calls } = fakeStore();
		const kv = fakeKv();
		// a fresh instance per request is what workers do, so no memory layer between them
		await cachedStore(store, { kv }).getUser('u1');
		const other = await cachedStore(store, { kv }).getUser('u1');
		expect(other).toEqual(USER);
		expect(calls).toEqual(['getUser:u1']);
	});

	it('never caches an unknown user', async () => {
		const { store, calls } = fakeStore();
		const kv = fakeKv();
		const c = cachedStore(store, { kv });
		expect(await c.getUser('nobody')).toBeNull();
		expect(await c.getUser('nobody')).toBeNull();
		expect(calls).toEqual(['getUser:nobody', 'getUser:nobody']);
		expect(kv.data.size).toBe(0);
	});

	it('passes sessions straight through', async () => {
		const { store, calls } = fakeStore();
		const c = cachedStore(store, { kv: fakeKv() });
		await c.getSession('a');
		await c.getSession('a');
		expect(calls).toEqual(['getSession:a', 'getSession:a']);
	});

	it.each(['updateAuth', 'resetAccount', 'setTier', 'putSettings', 'deleteUser'] as const)(
		'drops the cached rows after %s (real case: stale tier after a storage-mode switch)',
		async (method) => {
			const { store, calls } = fakeStore();
			const kv = fakeKv();
			const c = cachedStore(store, { kv });
			await c.getUser('u1');
			await c.getKeys('u1');
			await c.getSettings('u1');
			await (c[method] as (...a: unknown[]) => Promise<void>)('u1', 2);
			expect(kv.data.size).toBe(0);
			await c.getUser('u1');
			expect(calls.filter((x) => x === 'getUser:u1')).toHaveLength(2);
		}
	);

	it('serves repeat reads from memory when kv is gone', async () => {
		const { store, calls } = fakeStore();
		const c = cachedStore(store);
		await c.getUser('u1');
		await c.getUser('u1');
		expect(calls).toEqual(['getUser:u1']);
	});

	it('expires the memory layer after a few seconds', async () => {
		const { store, calls } = fakeStore();
		let t = 1000;
		const c = cachedStore(store, { now: () => t });
		await c.getUser('u1');
		t += 4_000;
		await c.getUser('u1');
		expect(calls).toHaveLength(1);
		t += 2_000;
		await c.getUser('u1');
		expect(calls).toHaveLength(2);
	});

	it('shares one database read between concurrent misses', async () => {
		const { store, calls } = fakeStore();
		const c = cachedStore(store, { kv: fakeKv() });
		const rows = await Promise.all([c.getUser('u1'), c.getUser('u1'), c.getUser('u1')]);
		expect(rows.every((r) => r?.id === 'u1')).toBe(true);
		expect(calls).toEqual(['getUser:u1']);
	});

	it('does not cache a read that raced a write', async () => {
		const { store, calls } = fakeStore();
		const c = cachedStore(store, { kv: fakeKv() });
		const slow = c.getUser('u1');
		await c.setTier('u1', 2, {} as never);
		await slow;
		const fresh = await c.getUser('u1');
		expect(fresh?.tier).toBe(2);
		expect(calls.filter((x) => x === 'getUser:u1')).toHaveLength(2);
	});
});
