import type { ReleaseRecord, ReleaseSeenRow, ReleaseStore, SqlDriver } from '@skylight/ports';

// seen versions get their own table so the migration stays re-runnable (no ALTER); no row means never dismissed
const MIGRATIONS = [
	`CREATE TABLE IF NOT EXISTS releases (
		version INTEGER PRIMARY KEY,
		title TEXT NOT NULL,
		body TEXT NOT NULL,
		created_at INTEGER NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS release_seen (
		user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
		version INTEGER NOT NULL
	)`
];

interface ReleaseRow {
	version: number;
	title: string;
	body: string;
	created_at: number;
}

const toRecord = (r: ReleaseRow): ReleaseRecord => ({
	version: r.version,
	title: r.title,
	body: r.body,
	createdAt: r.created_at
});

export class SqlReleaseStore implements ReleaseStore {
	readonly #db: SqlDriver;

	constructor(db: SqlDriver) {
		this.#db = db;
	}

	readonly schema = MIGRATIONS;

	async migrate(): Promise<void> {
		for (const sql of MIGRATIONS) await this.#db.exec(sql);
	}

	async latest(): Promise<ReleaseRecord | null> {
		const row = await this.#db.first<ReleaseRow>('SELECT * FROM releases ORDER BY version DESC LIMIT 1');
		return row ? toRecord(row) : null;
	}

	async list(): Promise<ReleaseRecord[]> {
		const rows = await this.#db.all<ReleaseRow>('SELECT * FROM releases ORDER BY version DESC');
		return rows.map(toRecord);
	}

	insert(rec: ReleaseRecord): Promise<void> {
		return this.#db.run('INSERT INTO releases (version, title, body, created_at) VALUES (?, ?, ?, ?)', [
			rec.version,
			rec.title,
			rec.body,
			rec.createdAt
		]);
	}

	async remove(version: number): Promise<void> {
		await this.#db.run('DELETE FROM releases WHERE version = ?', [version]);
		// the number gets reused by the next publish, so nobody may stay marked as having seen it
		await this.#db.run('UPDATE release_seen SET version = ? WHERE version > ?', [version - 1, version - 1]);
	}

	async seenVersion(userId: string): Promise<number | null> {
		const row = await this.#db.first<{ version: number }>('SELECT version FROM release_seen WHERE user_id = ?', [userId]);
		return row ? row.version : null;
	}

	setSeen(userId: string, version: number): Promise<void> {
		return this.#db.run(
			`INSERT INTO release_seen (user_id, version) VALUES (?, ?)
			 ON CONFLICT (user_id) DO UPDATE SET version = MAX(version, excluded.version)`,
			[userId, version]
		);
	}

	async seenRows(): Promise<ReleaseSeenRow[]> {
		const rows = await this.#db.all<{ id: string; email: string; created_at: number; version: number | null }>(
			'SELECT u.id, u.email, u.created_at, s.version FROM users u LEFT JOIN release_seen s ON s.user_id = u.id ORDER BY u.email'
		);
		return rows.map((r) => ({ userId: r.id, username: r.email, userCreatedAt: r.created_at, seen: r.version }));
	}
}
