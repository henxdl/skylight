import { describe, expect, it } from 'vitest';
import type { RateLimiter } from '@skylight/ports';
import { KvRateLimiter } from './index.js';

class MemoryRateLimiter implements RateLimiter {
	#n = new Map<string, number>();
	async hit(key: string, limit: number) {
		const n = (this.#n.get(key) ?? 0) + 1;
		this.#n.set(key, n);
		return { allowed: n <= limit, retryAfterSeconds: 1 };
	}
}

function kv() {
	const data = new Map<string, string>();
	const state = { puts: 0, quota: Infinity };
	return {
		state,
		get: async (k: string) => data.get(k) ?? null,
		put: async (k: string, v: string) => {
			if (state.puts >= state.quota) throw new Error('KV put() limit exceeded for the day.');
			state.puts++;
			data.set(k, v);
		}
	};
}

describe('KvRateLimiter', () => {
	it('counts in KV while it works', async () => {
		const store = kv();
		const l = new KvRateLimiter(store, new MemoryRateLimiter());
		expect((await l.hit('a', 2, 60)).allowed).toBe(true);
		expect((await l.hit('a', 2, 60)).allowed).toBe(true);
		expect((await l.hit('a', 2, 60)).allowed).toBe(false);
		expect(store.state.puts).toBe(3);
	});

	it('keeps separate counters per key, so two students on one household IP do not share a budget', async () => {
		const l = new KvRateLimiter(kv());
		expect((await l.hit('login:user:alice', 1, 60)).allowed).toBe(true);
		expect((await l.hit('login:user:bob', 1, 60)).allowed).toBe(true);
		expect((await l.hit('login:user:alice', 1, 60)).allowed).toBe(false);
	});

	it('keeps limiting in memory once KV refuses writes, instead of throwing', async () => {
		const store = kv();
		store.state.quota = 0;
		const l = new KvRateLimiter(store, new MemoryRateLimiter());
		expect((await l.hit('a', 2, 60)).allowed).toBe(true);
		expect((await l.hit('a', 2, 60)).allowed).toBe(true);
		expect((await l.hit('a', 2, 60)).allowed).toBe(false);
	});

	it('lets requests through when KV fails and there is no fallback', async () => {
		const store = kv();
		store.state.quota = 0;
		expect((await new KvRateLimiter(store).hit('a', 1, 60)).allowed).toBe(true);
	});
});
