import { describe, expect, it } from 'vitest';
import type { SqlDriver } from '@skylight/ports';
import { migrateOnce, schemaVersion, type Migratable } from './schema.js';

function fakeDb(fail = false) {
	let stored: string | null = null;
	const db = {
		async first() {
			if (fail || stored === null) throw new Error('no such table: schema_version');
			return { v: stored };
		},
		async exec() {},
		async batch(st: readonly { sql: string; params: readonly (string | number | null)[] }[]) {
			stored = st.at(-1)!.params[0] as string;
		}
	} as unknown as SqlDriver;
	return db;
}

function store(schema: string[]) {
	const s: Migratable & { runs: number } = {
		schema,
		runs: 0,
		async migrate() {
			s.runs++;
		}
	};
	return s;
}

describe('migrateOnce', () => {
	it('migrates a new database, then skips it on later cold starts', async () => {
		const db = fakeDb();
		const s = store(['CREATE TABLE a (x)']);
		await migrateOnce(db, [s]);
		await migrateOnce(db, [s]);
		expect(s.runs).toBe(1);
	});

	it('runs again when a migration is added', async () => {
		const db = fakeDb();
		const s = store(['CREATE TABLE a (x)']);
		await migrateOnce(db, [s]);
		const next = store(['CREATE TABLE a (x)', 'CREATE INDEX b ON a (x)']);
		await migrateOnce(db, [next]);
		expect(next.runs).toBe(1);
	});

	it('still migrates when the version read fails', async () => {
		const s = store(['CREATE TABLE a (x)']);
		await migrateOnce(fakeDb(true), [s]);
		expect(s.runs).toBe(1);
	});

	it('does not write the version when a migration fails', async () => {
		const db = fakeDb();
		const s = store(['CREATE TABLE a (x)']);
		s.migrate = () => Promise.reject(new Error('D1_ERROR'));
		await expect(migrateOnce(db, [s])).rejects.toThrow('D1_ERROR');
		const ok = store(['CREATE TABLE a (x)']);
		await migrateOnce(db, [ok]);
		expect(ok.runs).toBe(1);
	});

	it('gives different statements different versions', () => {
		expect(schemaVersion([store(['a'])])).not.toBe(schemaVersion([store(['b'])]));
	});
});
