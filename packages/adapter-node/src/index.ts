import type { RateLimitResult, RateLimiter } from '@skylight/ports';



// per-process counters, fine for one server, swap for kv/redis across instances
export class MemoryRateLimiter implements RateLimiter {
	readonly #hits = new Map<string, { count: number; resetAt: number }>();

	constructor(private readonly now: () => number = Date.now) {}

	async hit(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
		const t = this.now();
		let e = this.#hits.get(key);
		if (!e || e.resetAt <= t) {
			e = { count: 0, resetAt: t + windowSeconds * 1000 };
			this.#hits.set(key, e);
			if (this.#hits.size > 10_000) for (const [k, v] of this.#hits) if (v.resetAt <= t) this.#hits.delete(k);
		}
		e.count++;
		return { allowed: e.count <= limit, retryAfterSeconds: Math.max(1, Math.ceil((e.resetAt - t) / 1000)) };
	}
}
