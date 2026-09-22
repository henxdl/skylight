import type { AccountStore } from '@skylight/ports';

// short per-isolate cache in front of the account store, so d1 doesn't take a read on every request
interface CacheOptions {
	now?: () => number;
}

const MEM_TTL = 5_000; // other isolates can't invalidate this, so it stays short instead of exact

// only what every request re-reads: sessions and blobs go straight to the database
const KEYS: Record<string, string> = { getUser: 'user', getKeys: 'keys', getSettings: 'settings' };

// every method that changes a row a cached read returns, first arg is the user id
const WRITES = new Set(['updateAuth', 'updateUsername', 'resetAccount', 'setTier', 'putSettings', 'deleteUser']);

type Method = (...args: unknown[]) => Promise<unknown>;

export function cachedStore(store: AccountStore, opts: CacheOptions = {}): AccountStore {
	const now = opts.now ?? Date.now;
	const mem = new Map<string, { value: unknown; until: number }>();
	const inflight = new Map<string, Promise<unknown>>();
	let epoch = 0; // a load that started before a write must not put what it read back in the cache

	async function read<T>(key: string, load: () => Promise<T>): Promise<T> {
		const hit = mem.get(key);
		if (hit && hit.until > now()) return hit.value as T;
		// concurrent misses share one database read
		const pending = inflight.get(key);
		if (pending) return pending as Promise<T>;
		const p = (async () => {
			const at = epoch;
			const value = await load();
			// unknown users stay uncached so probing usernames can't fill it
			if (value !== null && at === epoch) mem.set(key, { value, until: now() + MEM_TTL });
			return value;
		})().finally(() => {
			if (inflight.get(key) === p) inflight.delete(key);
		});
		inflight.set(key, p);
		return p;
	}

	function forget(id: string): void {
		epoch++;
		for (const k of Object.values(KEYS)) {
			mem.delete(`ac:${k}:${id}`);
			inflight.delete(`ac:${k}:${id}`);
		}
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
						forget(id);
					}
				};
			}
			return fn.bind(target);
		}
	});
}
