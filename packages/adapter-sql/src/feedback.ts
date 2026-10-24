import type {
	FeedbackImageMeta,
	FeedbackImageRecord,
	FeedbackRecord,
	FeedbackStatus,
	FeedbackStore,
	SqlDriver
} from '@skylight/ports';

// on user delete the feedback loses its sender, not deleted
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
	)`,
	// bytes as base64 text because SqlDriver params are strings and numbers only
	`CREATE TABLE IF NOT EXISTS feedback_images (
		feedback_id TEXT NOT NULL REFERENCES feedback(id) ON DELETE CASCADE,
		pos INTEGER NOT NULL,
		mime TEXT NOT NULL,
		data TEXT NOT NULL,
		PRIMARY KEY (feedback_id, pos)
	)`,
	// guest rows carry the skyward username from their guest token; own table for the same no-ALTER reason
	`CREATE TABLE IF NOT EXISTS feedback_guests (
		feedback_id TEXT PRIMARY KEY REFERENCES feedback(id) ON DELETE CASCADE,
		guest_name TEXT NOT NULL
	)`,
	`CREATE INDEX IF NOT EXISTS feedback_guests_name ON feedback_guests(guest_name)`
];

const SELECT =
	'SELECT f.*, g.guest_name, r.reply, r.replied_at, r.seen_at FROM feedback f LEFT JOIN feedback_guests g ON g.feedback_id = f.id LEFT JOIN feedback_replies r ON r.feedback_id = f.id';

interface FeedbackRow {
	id: string;
	user_id: string | null;
	guest_name: string | null;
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
	guestName: r.guest_name,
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

	readonly schema = MIGRATIONS;

	async migrate(): Promise<void> {
		for (const sql of MIGRATIONS) await this.#db.exec(sql);
	}

	insert(rec: Omit<FeedbackRecord, 'reply'>): Promise<void> {
		const row = {
			sql: 'INSERT INTO feedback (id, user_id, category, message, status, created_at) VALUES (?, ?, ?, ?, ?, ?)',
			params: [rec.id, rec.userId, rec.category, rec.message, rec.status, rec.createdAt]
		};
		if (rec.guestName === null) return this.#db.run(row.sql, row.params);
		return this.#db.batch([row, { sql: 'INSERT INTO feedback_guests (feedback_id, guest_name) VALUES (?, ?)', params: [rec.id, rec.guestName] }]);
	}

	async insertImages(feedbackId: string, images: readonly FeedbackImageRecord[]): Promise<void> {
		for (const [i, img] of images.entries()) {
			await this.#db.run('INSERT INTO feedback_images (feedback_id, pos, mime, data) VALUES (?, ?, ?, ?)', [
				feedbackId,
				i,
				img.mime,
				img.data
			]);
		}
	}

	async imageMeta(ids: readonly string[]): Promise<FeedbackImageMeta[]> {
		if (ids.length === 0) return [];
		const rows = await this.#db.all<{ feedback_id: string; pos: number; mime: string }>(
			`SELECT feedback_id, pos, mime FROM feedback_images WHERE feedback_id IN (${ids.map(() => '?').join(', ')}) ORDER BY feedback_id, pos`,
			ids
		);
		return rows.map((r) => ({ feedbackId: r.feedback_id, pos: r.pos, mime: r.mime }));
	}

	image(feedbackId: string, pos: number): Promise<FeedbackImageRecord | null> {
		return this.#db.first<FeedbackImageRecord>('SELECT mime, data FROM feedback_images WHERE feedback_id = ? AND pos = ?', [
			feedbackId,
			pos
		]);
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

	async repliesForGuest(guestName: string): Promise<FeedbackRecord[]> {
		const rows = await this.#db.all<FeedbackRow>(
			`${SELECT} WHERE g.guest_name = ? AND r.reply IS NOT NULL ORDER BY r.replied_at DESC, f.id DESC`,
			[guestName]
		);
		return rows.map(toRecord);
	}

	async remove(id: string): Promise<void> {
		// explicit, not leaning on the cascade, in case foreign keys are off
		await this.#db.run('DELETE FROM feedback_images WHERE feedback_id = ?', [id]);
		await this.#db.run('DELETE FROM feedback_replies WHERE feedback_id = ?', [id]);
		await this.#db.run('DELETE FROM feedback_guests WHERE feedback_id = ?', [id]);
		await this.#db.run('DELETE FROM feedback WHERE id = ?', [id]);
	}
}
