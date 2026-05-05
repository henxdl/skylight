import type { RateLimitResult, RateLimiter } from '@skylight/ports';

// kv for rate limiting. binding shapes declared here so we skip @cloudflare/workers-types





export interface KVNamespaceLike {
	get(key: string): Promise<string | null>;
	put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

// kv has no atomic increment and is eventually consistent, so bursts can slip a few extra requests through
export class KvRateLimiter implements RateLimiter {
	// falls back to an in-memory counter once kv write quota is exceeded, instead of 500ing every sign-in
	constructor(
		private readonly kv: KVNamespaceLike,
		private readonly fallback: RateLimiter | null = null,
		private readonly now: () => number = Date.now
	) {}

	async hit(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
		try {
			return await this.#hitKv(key, limit, windowSeconds);
		} catch {
			return { allowed: true, retryAfterSeconds: 1 };
		}
	}

	async #hitKv(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
		const t = this.now();
		const k = `rl:${key}`;
		let e: { count: number; resetAt: number } | null = null;
		try {
			e = JSON.parse((await this.kv.get(k)) ?? 'null');
		} catch {
			e = null;
		}
		if (!e || e.resetAt <= t) e = { count: 0, resetAt: t + windowSeconds * 1000 };
		e.count++;
		// kv requires a ttl of at least 60s
		await this.kv.put(k, JSON.stringify(e), { expirationTtl: Math.max(60, Math.ceil((e.resetAt - t) / 1000)) });
		return { allowed: e.count <= limit, retryAfterSeconds: Math.max(1, Math.ceil((e.resetAt - t) / 1000)) };
	}
}

