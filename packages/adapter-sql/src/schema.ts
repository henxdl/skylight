// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import type { SqlDriver } from '@skylight/ports';

export interface Migratable {
	readonly schema: readonly string[];
	migrate(): Promise<void>;
}

// FNV-1a over every statement, so a new migration can't ship without changing the version
export function schemaVersion(stores: readonly Migratable[]): string {
	let h = 0x811c9dc5;
	for (const sql of stores.flatMap((s) => s.schema)) {
		for (let i = 0; i < sql.length; i++) h = Math.imul(h ^ sql.charCodeAt(i), 0x01000193);
	}
	return (h >>> 0).toString(16);
}

// a cold isolate on the free plan has 10ms of cpu, one read beats a round trip per statement
export async function migrateOnce(db: SqlDriver, stores: readonly Migratable[]): Promise<void> {
	const v = schemaVersion(stores);
	const row = await db.first<{ v: string }>('SELECT v FROM schema_version').catch(() => null);
	if (row?.v === v) return;
	for (const s of stores) await s.migrate();
	await db.exec('CREATE TABLE IF NOT EXISTS schema_version (v TEXT NOT NULL)');
	await db.batch([
		{ sql: 'DELETE FROM schema_version', params: [] },
		{ sql: 'INSERT INTO schema_version (v) VALUES (?)', params: [v] }
	]);
}
