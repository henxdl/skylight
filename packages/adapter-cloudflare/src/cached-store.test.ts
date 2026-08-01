import { describe, expect, it } from 'vitest';
import type { AccountStore } from '@skylight/ports';
import { cachedAccountStore } from './cached-store.js';

function setup() {
	const data = new Map<string, string>();
	const kv = {
		get: async (k: string) => data.get(k) ?? null,
		put: async (k: string, v: string) => void data.set(k, v),
		delete: async (k: string) => void data.delete(k)
	};
	const calls = { getUser: 0, getKeys: 0 };
	const clock = { t: 0 };
	const inner = {
		getUser: async (id: string) => (calls.getUser++, { id }),
		getKeys: async (id: string) => (calls.getKeys++, { userId: id }),
		createUser: async () => {},
		resetAccount: async () => {},
		setTier: async () => {},
		updateAuth: async () => {},
		deleteUser: async () => {},
		revokeSession: async () => {}
	};
	const store = cachedAccountStore(inner as unknown as AccountStore, kv, () => clock.t);
	return { store, calls, clock, data };
}

describe('cachedAccountStore', () => {
	it('answers a repeat read from cache instead of asking the database again', async () => {
		const { store, calls } = setup();
		expect(await store.getUser('u1')).toEqual({ id: 'u1' });
		expect(await store.getUser('u1')).toEqual({ id: 'u1' });
		await store.getKeys('u1');
		expect(calls).toEqual({ getUser: 1, getKeys: 1 });
	});

	it('forgets a user after every kind of change to them', async () => {
		const { store, calls, data } = setup();
		const changes: Array<() => Promise<void>> = [
			() => store.createUser({ id: 'u1' } as never, {} as never),
			() => store.resetAccount('u1', {} as never, {} as never, [], 0),
			() => store.setTier('u1', 2, {} as never),
			() => store.updateAuth('u1', {} as never, ''),
			() => store.deleteUser('u1')
		];
		for (const change of changes) {
			await store.getUser('u1');
			await store.getKeys('u1');
			const before = calls.getUser;
			await change();
			expect(data.size).toBe(0);
			await store.getUser('u1');
			expect(calls.getUser).toBe(before + 1);
		}
	});

	it('leaves reads of other users alone when one user changes', async () => {
		const { store, calls } = setup();
		await store.getUser('u2');
		await store.setTier('u1', 2, {} as never);
		await store.getUser('u2');
		expect(calls.getUser).toBe(1);
	});

	it('serves from memory for a moment and then goes back to KV, not the database', async () => {
		const { store, calls, clock, data } = setup();
		await store.getUser('u1');
		data.set('acct:getUser:u1', JSON.stringify({ id: 'from-kv' }));
		expect(await store.getUser('u1')).toEqual({ id: 'u1' });
		clock.t = 6_000;
		expect(await store.getUser('u1')).toEqual({ id: 'from-kv' });
		expect(calls.getUser).toBe(1);
	});

	it('shares one database read between simultaneous misses', async () => {
		const { store, calls } = setup();
		await Promise.all([store.getUser('u1'), store.getUser('u1'), store.getUser('u1')]);
		expect(calls.getUser).toBe(1);
	});
});
