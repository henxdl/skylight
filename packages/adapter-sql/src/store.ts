// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import {
	EmailTakenError,
	SkywardTakenError,
	type PushSubscriptionRecord,
	type AccountStore,
	type BackgroundCounts,
	type BlobKind,
	type BlobRecord,
	type DeletionRecord,
	type HandoffRecord,
	type KeyRecord,
	type SessionRecord,
	type SqlDriver,
	type SqlStatement,
	type ThemeCount,
	type Tier,
	type UserRecord
} from '@skylight/ports';

// tables cascade on delete but deleteUser also deletes explicitly, belt and suspenders
export const MIGRATIONS: readonly string[] = [
	`CREATE TABLE IF NOT EXISTS users (
		id TEXT PRIMARY KEY,
		email TEXT NOT NULL UNIQUE,
		skyward_hash TEXT NOT NULL UNIQUE,
		salt TEXT NOT NULL,
		verifier TEXT NOT NULL,
		iterations INTEGER NOT NULL,
		tier INTEGER NOT NULL CHECK (tier IN (1, 2)),
		created_at INTEGER NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS user_keys (
		user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
		wrap_user TEXT NOT NULL,
		wrap_srv TEXT
	)`,
	`CREATE TABLE IF NOT EXISTS blobs (
		user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		kind TEXT NOT NULL,
		ciphertext TEXT NOT NULL,
		updated_at INTEGER NOT NULL,
		PRIMARY KEY (user_id, kind)
	)`,
	`CREATE TABLE IF NOT EXISTS settings (
		user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
		json TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS sessions (
		id TEXT PRIMARY KEY,
		user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		expires_at INTEGER NOT NULL,
		revoked INTEGER NOT NULL DEFAULT 0
	)`,
	`CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id)`,
	`CREATE TABLE IF NOT EXISTS push_subscriptions (
		endpoint TEXT PRIMARY KEY,
		user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		p256dh TEXT NOT NULL,
		auth TEXT NOT NULL,
		created_at INTEGER NOT NULL
	)`,
	`CREATE INDEX IF NOT EXISTS push_user ON push_subscriptions(user_id)`,
	// user_id not a foreign key on purpose, failed logins for unknown emails have none
	`CREATE TABLE IF NOT EXISTS audit_log (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		user_id TEXT,
		event TEXT NOT NULL,
		at INTEGER NOT NULL
	)`,
	`CREATE INDEX IF NOT EXISTS users_tier_created ON users(tier, created_at)`,
	// own table so migrate stays re-runnable (no ALTER), older rows read as unknown
	`CREATE TABLE IF NOT EXISTS push_labels (
		endpoint TEXT PRIMARY KEY REFERENCES push_subscriptions(endpoint) ON DELETE CASCADE,
		label TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS handoffs (
		id_hash TEXT PRIMARY KEY,
		user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		ciphertext TEXT NOT NULL,
		expires_at INTEGER NOT NULL,
		used INTEGER NOT NULL DEFAULT 0
	)`,
	`CREATE INDEX IF NOT EXISTS handoffs_expires ON handoffs(expires_at)`,
	`CREATE INDEX IF NOT EXISTS handoffs_user ON handoffs(user_id)`,
	// a row here is a soft-deleted user; own table, no ALTER
	`CREATE TABLE IF NOT EXISTS deletions (
		user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
		token_hash TEXT NOT NULL UNIQUE,
		ciphertext TEXT NOT NULL,
		deleted_at INTEGER NOT NULL,
		expires_at INTEGER NOT NULL,
		farewell INTEGER NOT NULL DEFAULT 0
	)`,
	`CREATE INDEX IF NOT EXISTS deletions_expires ON deletions(expires_at)`
];

const LIVE = 'NOT EXISTS (SELECT 1 FROM deletions d WHERE d.user_id = users.id)';

interface DeletionRow {
	user_id: string;
	token_hash: string;
	ciphertext: string;
	deleted_at: number;
	expires_at: number;
	farewell: number;
}

const toDeletion = (r: DeletionRow): DeletionRecord => ({
	userId: r.user_id,
	tokenHash: r.token_hash,
	ciphertext: r.ciphertext,
	deletedAt: r.deleted_at,
	expiresAt: r.expires_at,
	farewell: r.farewell === 1
});

const UNKNOWN_DEVICE = 'Unknown device';

interface UserRow {
	id: string;
	email: string;
	skyward_hash: string;
	salt: string;
	verifier: string;
	iterations: number;
	tier: number;
	created_at: number;
}

const toUser = (r: UserRow): UserRecord => ({
	id: r.id,
	email: r.email,
	skywardHash: r.skyward_hash,
	salt: r.salt,
	verifier: r.verifier,
	iterations: r.iterations,
	tier: r.tier as Tier,
	createdAt: r.created_at
});

export class SqlAccountStore implements AccountStore {
	constructor(private readonly db: SqlDriver) {}

	readonly schema = MIGRATIONS;

	// idempotent
	async migrate(): Promise<void> {
		for (const sql of MIGRATIONS) await this.db.exec(sql);
	}

	async createUser(user: UserRecord, keys: KeyRecord): Promise<void> {
		const statements: SqlStatement[] = [
			{
				sql: 'INSERT INTO users (id, email, skyward_hash, salt, verifier, iterations, tier, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
				params: [user.id, user.email, user.skywardHash, user.salt, user.verifier, user.iterations, user.tier, user.createdAt]
			},
			{
				sql: 'INSERT INTO user_keys (user_id, wrap_user, wrap_srv) VALUES (?, ?, ?)',
				params: [keys.userId, keys.wrapUser, keys.wrapSrv]
			}
		];
		try {
			await this.db.batch(statements);
		} catch (e) {
			const msg = String(e instanceof Error ? e.message : e);
			// sqlite/d1 name the violated column, eg "UNIQUE constraint failed: users.skyward_hash"
			if (/skyward_hash/i.test(msg)) throw new SkywardTakenError();
			if (/unique|constraint/i.test(msg)) throw new EmailTakenError();
			throw e;
		}
	}

	async findUserByEmail(email: string): Promise<UserRecord | null> {
		const r = await this.db.first<UserRow>(`SELECT * FROM users WHERE email = ? AND ${LIVE}`, [email]);
		return r ? toUser(r) : null;
	}

	async findUserBySkywardHash(hash: string): Promise<UserRecord | null> {
		const r = await this.db.first<UserRow>(`SELECT * FROM users WHERE skyward_hash = ? AND ${LIVE}`, [hash]);
		return r ? toUser(r) : null;
	}

	async getUser(id: string): Promise<UserRecord | null> {
		const r = await this.db.first<UserRow>(`SELECT * FROM users WHERE id = ? AND ${LIVE}`, [id]);
		return r ? toUser(r) : null;
	}

	async getKeys(userId: string): Promise<KeyRecord | null> {
		const r = await this.db.first<{ user_id: string; wrap_user: string; wrap_srv: string | null }>(
			'SELECT * FROM user_keys WHERE user_id = ?',
			[userId]
		);
		return r ? { userId: r.user_id, wrapUser: r.wrap_user, wrapSrv: r.wrap_srv } : null;
	}

	async updateAuth(
		userId: string,
		auth: Pick<UserRecord, 'salt' | 'verifier' | 'iterations'>,
		wrapUser: string
	): Promise<void> {
		await this.db.batch([
			{
				sql: 'UPDATE users SET salt = ?, verifier = ?, iterations = ? WHERE id = ?',
				params: [auth.salt, auth.verifier, auth.iterations, userId]
			},
			{ sql: 'UPDATE user_keys SET wrap_user = ? WHERE user_id = ?', params: [wrapUser, userId] }
		]);
	}

	async updateUsername(userId: string, username: string): Promise<void> {
		try {
			await this.db.run('UPDATE users SET email = ? WHERE id = ?', [username, userId]);
		} catch (e) {
			if (/unique|constraint/i.test(String(e instanceof Error ? e.message : e))) throw new EmailTakenError();
			throw e;
		}
	}

	async resetAccount(
		userId: string,
		auth: Pick<UserRecord, 'salt' | 'verifier' | 'iterations'>,
		keys: KeyRecord,
		blobs: readonly { kind: BlobKind; ciphertext: string | null }[],
		now: number
	): Promise<void> {
		const statements: SqlStatement[] = [
			{
				sql: 'UPDATE users SET salt = ?, verifier = ?, iterations = ? WHERE id = ?',
				params: [auth.salt, auth.verifier, auth.iterations, userId]
			},
			{ sql: 'DELETE FROM user_keys WHERE user_id = ?', params: [userId] },
			{
				sql: 'INSERT INTO user_keys (user_id, wrap_user, wrap_srv) VALUES (?, ?, ?)',
				params: [userId, keys.wrapUser, keys.wrapSrv]
			}
		];
		for (const b of blobs) {
			statements.push(
				b.ciphertext === null
					? { sql: 'DELETE FROM blobs WHERE user_id = ? AND kind = ?', params: [userId, b.kind] }
					: {
							sql: `INSERT INTO blobs (user_id, kind, ciphertext, updated_at) VALUES (?, ?, ?, ?)
								 ON CONFLICT (user_id, kind) DO UPDATE SET ciphertext = excluded.ciphertext, updated_at = excluded.updated_at`,
							params: [userId, b.kind, b.ciphertext, now]
						}
			);
		}
		statements.push({ sql: 'UPDATE sessions SET revoked = 1 WHERE user_id = ?', params: [userId] });
		await this.db.batch(statements);
	}

	async setTier(userId: string, tier: Tier, keys: KeyRecord): Promise<void> {
		await this.db.batch([
			{ sql: 'UPDATE users SET tier = ? WHERE id = ?', params: [tier, userId] },
			{ sql: 'DELETE FROM user_keys WHERE user_id = ?', params: [userId] },
			{
				sql: 'INSERT INTO user_keys (user_id, wrap_user, wrap_srv) VALUES (?, ?, ?)',
				params: [userId, keys.wrapUser, keys.wrapSrv]
			}
		]);
	}

	async listUsersByTier(tier: Tier): Promise<UserRecord[]> {
		return (await this.db.all<UserRow>(`SELECT * FROM users WHERE tier = ? AND ${LIVE} ORDER BY created_at`, [tier])).map(toUser);
	}

	async countBackground(): Promise<BackgroundCounts> {
		const r = await this.db.first<{ users: number; with_push: number }>(
			`SELECT (SELECT COUNT(*) FROM users WHERE tier = 2 AND ${LIVE}) AS users,
			        (SELECT COUNT(DISTINCT p.user_id) FROM push_subscriptions p JOIN users ON users.id = p.user_id WHERE users.tier = 2 AND ${LIVE}) AS with_push`
		);
		return { users: r?.users ?? 0, withPush: r?.with_push ?? 0 };
	}

	// two single-table scans, no join; accounts with no settings row are on the default
	async countThemes(): Promise<ThemeCount[]> {
		const rows = await this.db.all<{ theme: string | null; n: number }>(
			`SELECT json_extract(json, '$.theme') AS theme, COUNT(*) AS n FROM settings GROUP BY theme`
		);
		const users = (await this.db.first<{ n: number }>('SELECT COUNT(*) AS n FROM users'))?.n ?? 0;
		const out = rows.filter((r) => typeof r.theme === 'string' && r.theme).map((r) => ({ theme: r.theme!, n: r.n }));
		const unset = users - out.reduce((a, r) => a + r.n, 0);
		if (unset > 0) out.push({ theme: '', n: unset });
		return out.sort((a, b) => b.n - a.n);
	}

	async putBlob(userId: string, kind: BlobKind, ciphertext: string, now: number): Promise<void> {
		await this.db.run(
			`INSERT INTO blobs (user_id, kind, ciphertext, updated_at) VALUES (?, ?, ?, ?)
			 ON CONFLICT (user_id, kind) DO UPDATE SET ciphertext = excluded.ciphertext, updated_at = excluded.updated_at`,
			[userId, kind, ciphertext, now]
		);
	}

	async getBlob(userId: string, kind: BlobKind): Promise<BlobRecord | null> {
		const r = await this.db.first<{ ciphertext: string; updated_at: number }>(
			'SELECT ciphertext, updated_at FROM blobs WHERE user_id = ? AND kind = ?',
			[userId, kind]
		);
		return r ? { ciphertext: r.ciphertext, updatedAt: r.updated_at } : null;
	}

	async deleteBlob(userId: string, kind: BlobKind): Promise<void> {
		await this.db.run('DELETE FROM blobs WHERE user_id = ? AND kind = ?', [userId, kind]);
	}

	async addPushSubscription(userId: string, sub: PushSubscriptionRecord): Promise<void> {
		await this.db.batch([
			{
				sql: `INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?)
					 ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = excluded.created_at`,
				params: [sub.endpoint, userId, sub.p256dh, sub.auth, sub.createdAt]
			},
			{
				sql: 'INSERT INTO push_labels (endpoint, label) VALUES (?, ?) ON CONFLICT (endpoint) DO UPDATE SET label = excluded.label',
				params: [sub.endpoint, sub.label]
			}
		]);
	}

	async listPushSubscriptions(userId: string): Promise<PushSubscriptionRecord[]> {
		return (
			await this.db.all<{ endpoint: string; p256dh: string; auth: string; created_at: number; label: string | null }>(
				`SELECT p.endpoint, p.p256dh, p.auth, p.created_at, l.label FROM push_subscriptions p
				 LEFT JOIN push_labels l ON l.endpoint = p.endpoint WHERE p.user_id = ? ORDER BY p.created_at`,
				[userId]
			)
		).map((r) => ({ endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth, label: r.label ?? UNKNOWN_DEVICE, createdAt: r.created_at }));
	}

	async removePushSubscription(userId: string, endpoint: string): Promise<void> {
		await this.db.batch([
			{
				sql: 'DELETE FROM push_labels WHERE endpoint IN (SELECT endpoint FROM push_subscriptions WHERE endpoint = ? AND user_id = ?)',
				params: [endpoint, userId]
			},
			{ sql: 'DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?', params: [endpoint, userId] }
		]);
	}

	async getSettings(userId: string): Promise<Record<string, unknown>> {
		const r = await this.db.first<{ json: string }>('SELECT json FROM settings WHERE user_id = ?', [userId]);
		if (!r) return {};
		try {
			return JSON.parse(r.json) as Record<string, unknown>;
		} catch {
			return {};
		}
	}

	async putSettings(userId: string, settings: Record<string, unknown>): Promise<void> {
		await this.db.run(
			`INSERT INTO settings (user_id, json) VALUES (?, ?)
			 ON CONFLICT (user_id) DO UPDATE SET json = excluded.json`,
			[userId, JSON.stringify(settings)]
		);
	}

	async createSession(s: SessionRecord): Promise<void> {
		await this.db.run('INSERT INTO sessions (id, user_id, expires_at, revoked) VALUES (?, ?, ?, 0)', [
			s.id,
			s.userId,
			s.expiresAt
		]);
	}

	async getSession(id: string): Promise<SessionRecord | null> {
		const r = await this.db.first<{ id: string; user_id: string; expires_at: number; revoked: number }>(
			'SELECT * FROM sessions WHERE id = ?',
			[id]
		);
		return r ? { id: r.id, userId: r.user_id, expiresAt: r.expires_at, revoked: r.revoked === 1 } : null;
	}

	async extendSession(id: string, expiresAt: number): Promise<void> {
		await this.db.run('UPDATE sessions SET expires_at = ? WHERE id = ? AND revoked = 0', [expiresAt, id]);
	}

	async revokeSession(id: string): Promise<void> {
		await this.db.run('UPDATE sessions SET revoked = 1 WHERE id = ?', [id]);
	}

	async revokeUserSessions(userId: string): Promise<void> {
		await this.db.run('UPDATE sessions SET revoked = 1 WHERE user_id = ?', [userId]);
	}

	async createHandoff(h: HandoffRecord, now: number): Promise<void> {
		await this.db.batch([
			{ sql: 'DELETE FROM handoffs WHERE expires_at <= ?', params: [now] },
			{
				sql: 'INSERT INTO handoffs (id_hash, user_id, ciphertext, expires_at, used) VALUES (?, ?, ?, ?, ?)',
				params: [h.idHash, h.userId, h.ciphertext, h.expiresAt, h.used ? 1 : 0]
			}
		]);
	}

	async getHandoff(idHash: string): Promise<HandoffRecord | null> {
		const r = await this.db.first<{ id_hash: string; user_id: string; ciphertext: string; expires_at: number; used: number }>(
			'SELECT * FROM handoffs WHERE id_hash = ?',
			[idHash]
		);
		return r ? { idHash: r.id_hash, userId: r.user_id, ciphertext: r.ciphertext, expiresAt: r.expires_at, used: r.used === 1 } : null;
	}

	async claimHandoff(idHash: string, now: number): Promise<boolean> {
		const r = await this.db.first<{ id_hash: string }>(
			`UPDATE handoffs SET used = 1, ciphertext = '' WHERE id_hash = ? AND used = 0 AND expires_at > ? RETURNING id_hash`,
			[idHash, now]
		);
		return r !== null;
	}

	async audit(userId: string | null, event: string, at: number): Promise<void> {
		await this.db.run('INSERT INTO audit_log (user_id, event, at) VALUES (?, ?, ?)', [userId, event, at]);
	}

	async softDeleteUser(userId: string, d: DeletionRecord): Promise<void> {
		await this.db.batch([
			{ sql: 'UPDATE sessions SET revoked = 1 WHERE user_id = ?', params: [userId] },
			{ sql: 'DELETE FROM handoffs WHERE user_id = ?', params: [userId] },
			{
				sql: `INSERT INTO deletions (user_id, token_hash, ciphertext, deleted_at, expires_at, farewell) VALUES (?, ?, ?, ?, ?, ?)
					 ON CONFLICT (user_id) DO UPDATE SET token_hash = excluded.token_hash, ciphertext = excluded.ciphertext,
					 deleted_at = excluded.deleted_at, expires_at = excluded.expires_at, farewell = excluded.farewell`,
				params: [userId, d.tokenHash, d.ciphertext, d.deletedAt, d.expiresAt, d.farewell ? 1 : 0]
			}
		]);
	}

	async getDeletion(tokenHash: string): Promise<DeletionRecord | null> {
		const r = await this.db.first<DeletionRow>('SELECT * FROM deletions WHERE token_hash = ?', [tokenHash]);
		return r ? toDeletion(r) : null;
	}

	async claimRestore(tokenHash: string, now: number): Promise<boolean> {
		const r = await this.db.first<{ user_id: string }>(
			'DELETE FROM deletions WHERE token_hash = ? AND expires_at > ? RETURNING user_id',
			[tokenHash, now]
		);
		return r !== null;
	}

	async claimFarewell(tokenHash: string, now: number): Promise<string | null> {
		const r = await this.db.first<{ user_id: string }>(
			'UPDATE deletions SET farewell = 1 WHERE token_hash = ? AND farewell = 0 AND expires_at > ? RETURNING user_id',
			[tokenHash, now]
		);
		return r?.user_id ?? null;
	}

	async expiredDeletions(now: number, limit: number): Promise<string[]> {
		const rows = await this.db.all<{ user_id: string }>(
			'SELECT user_id FROM deletions WHERE expires_at <= ? ORDER BY expires_at LIMIT ?',
			[now, limit]
		);
		return rows.map((r) => r.user_id);
	}

	async deletedHolders(email: string, skywardHash: string): Promise<string[]> {
		const rows = await this.db.all<{ user_id: string }>(
			`SELECT d.user_id FROM users u JOIN deletions d ON d.user_id = u.id WHERE u.email = ?
			 UNION SELECT d.user_id FROM users u JOIN deletions d ON d.user_id = u.id WHERE u.skyward_hash = ?`,
			[email, skywardHash]
		);
		return rows.map((r) => r.user_id);
	}

	async deleteUser(userId: string): Promise<void> {
		await this.db.batch([
			{ sql: 'DELETE FROM blobs WHERE user_id = ?', params: [userId] },
			{
				sql: 'DELETE FROM push_labels WHERE endpoint IN (SELECT endpoint FROM push_subscriptions WHERE user_id = ?)',
				params: [userId]
			},
			{ sql: 'DELETE FROM push_subscriptions WHERE user_id = ?', params: [userId] },
			{ sql: 'DELETE FROM settings WHERE user_id = ?', params: [userId] },
			{ sql: 'DELETE FROM sessions WHERE user_id = ?', params: [userId] },
			{ sql: 'DELETE FROM handoffs WHERE user_id = ?', params: [userId] },
			{ sql: 'DELETE FROM deletions WHERE user_id = ?', params: [userId] },
			{ sql: 'DELETE FROM user_keys WHERE user_id = ?', params: [userId] },
			{ sql: 'DELETE FROM audit_log WHERE user_id = ?', params: [userId] },
			{ sql: 'DELETE FROM users WHERE id = ?', params: [userId] }
		]);
	}
}
