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
	`CREATE INDEX IF NOT EXISTS feedback_created ON feedback(created_at)`,
	// own table so the migration stays re-runnable (no ALTER); one reply per entry, editing it makes it unseen again
	`CREATE TABLE IF NOT EXISTS feedback_replies (
		feedback_id TEXT PRIMARY KEY REFERENCES feedback(id) ON DELETE CASCADE,
		reply TEXT NOT NULL,
		replied_at INTEGER NOT NULL,
		seen_at INTEGER
	)`
];

const SELECT =
	'SELECT f.*, r.reply, r.replied_at, r.seen_at FROM feedback f LEFT JOIN feedback_replies r ON r.feedback_id = f.id';

interface FeedbackRow {
	id: string;
	user_id: string | null;
	category: FeedbackRecord['category'];
	message: string;
	status: FeedbackStatus;
	created_at: number;
	reply: string | null;
	replied_at: number | null;
	seen_at: number | null;
}

const toRecord = (r: FeedbackRow): FeedbackRecord => ({
	id: r.id,
	userId: r.user_id,
	category: r.category,
	message: r.message,
	status: r.status,
	createdAt: r.created_at,
	reply: r.reply === null || r.replied_at === null ? null : { text: r.reply, at: r.replied_at, seenAt: r.seen_at }
});

export class SqlFeedbackStore implements FeedbackStore {
	readonly #db: SqlDriver;

	constructor(db: SqlDriver) {
		this.#db = db;
	}

	async migrate(): Promise<void> {
		for (const sql of MIGRATIONS) await this.#db.exec(sql);
	}

	insert(rec: Omit<FeedbackRecord, 'reply'>): Promise<void> {
		return this.#db.run(
			'INSERT INTO feedback (id, user_id, category, message, status, created_at) VALUES (?, ?, ?, ?, ?, ?)',
			[rec.id, rec.userId, rec.category, rec.message, rec.status, rec.createdAt]
		);
	}

	async list(limit: number): Promise<FeedbackRecord[]> {
		const rows = await this.#db.all<FeedbackRow>(
			`${SELECT} ORDER BY f.created_at DESC, f.id DESC LIMIT ?`,
			[limit]
		);
		return rows.map(toRecord);
	}

	async get(id: string): Promise<FeedbackRecord | null> {
		const row = await this.#db.first<FeedbackRow>(`${SELECT} WHERE f.id = ?`, [id]);
		return row ? toRecord(row) : null;
	}

	setStatus(id: string, status: FeedbackStatus): Promise<void> {
		return this.#db.run('UPDATE feedback SET status = ? WHERE id = ?', [status, id]);
	}

	setReply(id: string, text: string, at: number): Promise<void> {
		return this.#db.run(
			`INSERT INTO feedback_replies (feedback_id, reply, replied_at, seen_at) VALUES (?, ?, ?, NULL)
			 ON CONFLICT (feedback_id) DO UPDATE SET reply = excluded.reply, replied_at = excluded.replied_at, seen_at = NULL`,
			[id, text, at]
		);
	}

	markReplySeen(id: string, at: number): Promise<void> {
		return this.#db.run('UPDATE feedback_replies SET seen_at = ? WHERE feedback_id = ? AND seen_at IS NULL', [at, id]);
	}

	async repliesFor(userId: string): Promise<FeedbackRecord[]> {
		const rows = await this.#db.all<FeedbackRow>(
			`${SELECT} WHERE f.user_id = ? AND r.reply IS NOT NULL ORDER BY r.replied_at DESC, f.id DESC`,
			[userId]
		);
		return rows.map(toRecord);
	}

	async remove(id: string): Promise<void> {
		// explicit, not leaning on the cascade, in case foreign keys are off
		await this.#db.run('DELETE FROM feedback_replies WHERE feedback_id = ?', [id]);
		await this.#db.run('DELETE FROM feedback WHERE id = ?', [id]);
	}
}
