// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import type { DatabaseSync } from 'node:sqlite';
import type { RateLimitResult, RateLimiter, SqlDriver, SqlStatement } from '@skylight/ports';

type Params = readonly (string | number | null)[];

export class NodeSqliteDriver implements SqlDriver {
	readonly #db: DatabaseSync;

	constructor(path: string) {
		// loaded at runtime not imported, vite strips the node: prefix on build and can't resolve sqlite
		const { DatabaseSync: Db } = process.getBuiltinModule('node:sqlite');
		this.#db = new Db(path);
		this.#db.exec('PRAGMA foreign_keys = ON');
		this.#db.exec('PRAGMA journal_mode = WAL');
	}

	async exec(sql: string): Promise<void> {
		this.#db.exec(sql);
	}

	async run(sql: string, params: Params = []): Promise<void> {
		this.#db.prepare(sql).run(...params);
	}

	async all<T>(sql: string, params: Params = []): Promise<T[]> {
		return this.#db.prepare(sql).all(...params) as T[];
	}

	async first<T>(sql: string, params: Params = []): Promise<T | null> {
		return (this.#db.prepare(sql).get(...params) as T | undefined) ?? null;
	}

	async batch(statements: readonly SqlStatement[]): Promise<void> {
		this.#db.exec('BEGIN');
		try {
			for (const s of statements) this.#db.prepare(s.sql).run(...(s.params ?? []));
			this.#db.exec('COMMIT');
		} catch (e) {
			this.#db.exec('ROLLBACK');
			throw e;
		}
	}

	close(): void {
		this.#db.close();
	}
}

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

	async peek(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
		const t = this.now();
		const e = this.#hits.get(key);
		if (!e || e.resetAt <= t) return { allowed: limit > 0, retryAfterSeconds: windowSeconds };
		return { allowed: e.count < limit, retryAfterSeconds: Math.max(1, Math.ceil((e.resetAt - t) / 1000)) };
	}
}
