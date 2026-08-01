import type { AccountStore } from '@skylight/ports';

// read-through kv cache in front of the account store, so d1 doesn't take a read on every request
export interface CacheKv {
	get(key: string): Promise<string | null>;
	put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
	delete(key: string): Promise<void>;
}

const KV_TTL = 60; // kv rejects anything under 60s

// only what every request re-reads: sessions and blobs go straight to the database
const KEYS: Record<string, string> = { getUser: 'user', getKeys: 'keys', getSettings: 'settings' };

// every method that changes a row a cached read returns, first arg is the user id
const WRITES = new Set(['updateAuth', 'resetAccount', 'setTier', 'putSettings', 'deleteUser']);

type Method = (...args: unknown[]) => Promise<unknown>;

export function cachedStore(store: AccountStore, opts: { kv: CacheKv }): AccountStore {
	const { kv } = opts;

	async function read<T>(key: string, load: () => Promise<T>): Promise<T> {
		try {
			const raw = await kv.get(key);
			if (raw !== null) return JSON.parse(raw) as T;
		} catch {
			/* kv down or a bad entry: read the database instead */
		}
		const value = await load();
		// unknown users stay uncached so probing usernames can't fill it
		if (value !== null) await kv.put(key, JSON.stringify(value), { expirationTtl: KV_TTL }).catch(() => {});
		return value;
	}

	async function forget(id: string): Promise<void> {
		await Promise.all(Object.values(KEYS).map((k) => kv.delete(`ac:${k}:${id}`).catch(() => {})));
	}

	return new Proxy(store, {
		get(target, prop) {
			const fn = typeof prop === 'string' ? (target as unknown as Record<string, Method>)[prop] : undefined;
			if (typeof prop !== 'string' || typeof fn !== 'function') return Reflect.get(target, prop);
			const kind = KEYS[prop];
			if (kind) return (id: string) => read(`ac:${kind}:${id}`, () => fn.call(target, id));
			if (WRITES.has(prop)) {
				return async (id: string, ...rest: unknown[]) => {
					try {
						return await fn.call(target, id, ...rest);
					} finally {
						await forget(id);
					}
				};
			}
			return fn.bind(target);
		}
	});
}
