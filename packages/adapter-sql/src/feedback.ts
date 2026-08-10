import type { FeedbackRecord, FeedbackStatus, FeedbackStore, SqlDriver } from '@skylight/ports';

// on user delete the feedback goes anonymous, not deleted
const MIGRATIONS = [
	`CREATE TABLE IF NOT EXISTS feedback (
		id TEXT PRIMARY KEY,
		user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
		category TEXT NOT NULL CHECK (category IN ('bug', 'idea', 'other')),
		message TEXT NOT NULL,
		status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'read', 'resolved')),
		created_at INTEGER NOT NULL
	)`,
	`CREATE INDEX IF NOT EXISTS feedback_created ON feedback(created_at)`
];

interface FeedbackRow {
	id: string;
	user_id: string | null;
	category: FeedbackRecord['category'];
	message: string;
	status: FeedbackStatus;
	created_at: number;
}

const toRecord = (r: FeedbackRow): FeedbackRecord => ({
	id: r.id,
	userId: r.user_id,
	category: r.category,
	message: r.message,
	status: r.status,
	createdAt: r.created_at
});

export class SqlFeedbackStore implements FeedbackStore {
	readonly #db: SqlDriver;

	constructor(db: SqlDriver) {
		this.#db = db;
	}

	async migrate(): Promise<void> {
		for (const sql of MIGRATIONS) await this.#db.exec(sql);
	}

	insert(rec: FeedbackRecord): Promise<void> {
		return this.#db.run(
			'INSERT INTO feedback (id, user_id, category, message, status, created_at) VALUES (?, ?, ?, ?, ?, ?)',
			[rec.id, rec.userId, rec.category, rec.message, rec.status, rec.createdAt]
		);
	}

	async list(limit: number): Promise<FeedbackRecord[]> {
		const rows = await this.#db.all<FeedbackRow>(
			'SELECT * FROM feedback ORDER BY created_at DESC, id DESC LIMIT ?',
			[limit]
		);
		return rows.map(toRecord);
	}

	async get(id: string): Promise<FeedbackRecord | null> {
		const row = await this.#db.first<FeedbackRow>('SELECT * FROM feedback WHERE id = ?', [id]);
		return row ? toRecord(row) : null;
	}

	setStatus(id: string, status: FeedbackStatus): Promise<void> {
		return this.#db.run('UPDATE feedback SET status = ? WHERE id = ?', [status, id]);
	}

	remove(id: string): Promise<void> {
		return this.#db.run('DELETE FROM feedback WHERE id = ?', [id]);
	}
}
