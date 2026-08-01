import type { AccountStore, UserRecord } from '@skylight/ports';
import type { KVNamespaceLike } from './index.js';

// account rows are read on every request and d1 reads are metered, so the hot lookups go through kv first

export interface KVCacheLike extends KVNamespaceLike {
	delete(key: string): Promise<void>;
}

const KV_TTL = 300; // seconds
// short on purpose, other worker instances can't invalidate this copy so they just let it expire
const MEM_MS = 5_000;

// changes that make the cached reads stale, each maps its arguments to the user id
const MUTATIONS: Record<string, (args: unknown[]) => string> = {
	createUser: (a) => (a[0] as UserRecord).id,
	resetAccount: (a) => a[0] as string,
	setTier: (a) => a[0] as string,
	updateAuth: (a) => a[0] as string,
	deleteUser: (a) => a[0] as string
};

const READS = ['getUser', 'getKeys'];

export function cachedAccountStore(store: AccountStore, kv: KVCacheLike, now: () => number = Date.now): AccountStore {
	const mem = new Map<string, { at: number; value: unknown }>();
	const inflight = new Map<string, Promise<unknown>>();

	async function fill(key: string, load: () => Promise<unknown>): Promise<unknown> {
		const hit = await kv.get(key).catch(() => null);
		const value = hit === null ? await load() : JSON.parse(hit);
		// a missing user is never cached, signup checks would keep seeing "not found" after they exist
		if (value === null) return value;
		if (hit === null) await kv.put(key, JSON.stringify(value), { expirationTtl: KV_TTL }).catch(() => {});
		mem.set(key, { at: now(), value });
		return value;
	}

	function read(key: string, load: () => Promise<unknown>): Promise<unknown> {
		const hit = mem.get(key);
		if (hit && now() - hit.at < MEM_MS) return Promise.resolve(hit.value);
		// two requests missing the same key at once should share one d1 read
		const pending = inflight.get(key) ?? fill(key, load).finally(() => inflight.delete(key));
		inflight.set(key, pending);
		return pending;
	}

	async function forget(id: string): Promise<void> {
		for (const name of READS) {
			const key = `acct:${name}:${id}`;
			mem.delete(key);
			await kv.delete(key).catch(() => {});
		}
	}

	return new Proxy(store, {
		get(target, prop, recv) {
			const fn = Reflect.get(target, prop, recv);
			if (typeof prop !== 'string' || typeof fn !== 'function') return fn;
			if (READS.includes(prop)) return (id: string) => read(`acct:${prop}:${id}`, () => fn.call(target, id));
			const who = MUTATIONS[prop];
			if (!who) return fn.bind(target);
			return async (...args: unknown[]) => {
				const out = await fn.apply(target, args);
				await forget(who(args));
				return out;
			};
		}
	});
}
