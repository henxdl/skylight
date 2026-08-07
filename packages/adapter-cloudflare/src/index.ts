import type { RateLimitResult, RateLimiter, SqlDriver, SqlStatement } from '@skylight/ports';

// d1 for sql, kv for rate limiting. binding shapes declared here so we skip @cloudflare/workers-types

type Params = readonly (string | number | null)[];

export interface D1PreparedStatementLike {
	bind(...values: unknown[]): D1PreparedStatementLike;
	run(): Promise<unknown>;
	all<T>(): Promise<{ results: T[] }>;
	first<T>(): Promise<T | null>;
}

export interface D1DatabaseLike {
	prepare(sql: string): D1PreparedStatementLike;
	batch(statements: D1PreparedStatementLike[]): Promise<unknown[]>;
}

export class D1Driver implements SqlDriver {
	constructor(private readonly db: D1DatabaseLike) {}

	private stmt(sql: string, params: Params = []) {
		return params.length ? this.db.prepare(sql).bind(...params) : this.db.prepare(sql);
	}

	// d1's exec() treats every newline as a statement boundary, breaks multi-line ddl
	async exec(sql: string): Promise<void> {
		await this.db.prepare(sql).run();
	}

	async run(sql: string, params?: Params): Promise<void> {
		await this.stmt(sql, params).run();
	}

	async all<T>(sql: string, params?: Params): Promise<T[]> {
		return (await this.stmt(sql, params).all<T>()).results;
	}

	first<T>(sql: string, params?: Params): Promise<T | null> {
		return this.stmt(sql, params).first<T>();
	}

	// d1 runs a batch as a single implicit transaction
	async batch(statements: readonly SqlStatement[]): Promise<void> {
		await this.db.batch(statements.map((s) => this.stmt(s.sql, s.params)));
	}
}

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
			// a silent fallback goes unnoticed until the kv quota is gone for the day, leave a log line
			console.warn('rate limiter: kv unavailable, falling back');
			return this.fallback ? this.fallback.hit(key, limit, windowSeconds) : { allowed: false, retryAfterSeconds: 60 };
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

export * from './cached-store.js';
