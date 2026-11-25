import type { RateLimitResult, RateLimiter, SqlDriver } from '@skylight/ports';

const MIGRATIONS = [
	`CREATE TABLE IF NOT EXISTS rate_limits (
		key TEXT PRIMARY KEY,
		count INTEGER NOT NULL,
		reset_at INTEGER NOT NULL
	)`,
	'CREATE INDEX IF NOT EXISTS rate_limits_reset ON rate_limits (reset_at)'
];

export class SqlRateLimiter implements RateLimiter {
	readonly schema = MIGRATIONS;
	readonly #db: SqlDriver;
	readonly #now: () => number;

	constructor(db: SqlDriver, now: () => number = Date.now) {
		this.#db = db;
		this.#now = now;
	}

	async migrate(): Promise<void> {
		for (const sql of MIGRATIONS) await this.#db.exec(sql);
	}

	async hit(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
		const t = this.#now();
		const next = t + windowSeconds * 1000;
		const row = await this.#db.first<{ count: number; reset_at: number }>(
			`INSERT INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?)
			 ON CONFLICT (key) DO UPDATE SET
				count = CASE WHEN reset_at <= ? THEN 1 WHEN count > ? THEN count ELSE count + 1 END,
				reset_at = CASE WHEN reset_at <= ? THEN ? ELSE reset_at END
			 RETURNING count, reset_at`,
			[key, next, t, limit, t, next]
		);
		// sweep expired rows on ~1% of hits so the table doesn't grow without a cron
		if (Math.random() < 0.01)
			await this.#db.run('DELETE FROM rate_limits WHERE reset_at <= ?', [t]);
		const wait = Math.ceil(((row?.reset_at ?? next) - t) / 1000);
		return { allowed: (row?.count ?? 1) <= limit, retryAfterSeconds: Math.max(1, wait) };
	}

	async peek(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
		const t = this.#now();
		const row = await this.#db.first<{ count: number; reset_at: number }>('SELECT count, reset_at FROM rate_limits WHERE key = ?', [key]);
		if (!row || row.reset_at <= t) return { allowed: limit > 0, retryAfterSeconds: windowSeconds };
		return { allowed: row.count < limit, retryAfterSeconds: Math.max(1, Math.ceil((row.reset_at - t) / 1000)) };
	}
}
