// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import type { SqlDriver, SqlStatement } from '@skylight/ports';

// d1 for sql. binding shapes declared here so we skip @cloudflare/workers-types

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
