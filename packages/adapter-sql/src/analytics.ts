// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import type { AnalyticsScope, AnalyticsStore, SchoolCount, SqlDriver } from '@skylight/ports';

const MIGRATIONS = [
	`CREATE TABLE IF NOT EXISTS analytics_counts (
		day TEXT NOT NULL,
		event TEXT NOT NULL,
		detail TEXT NOT NULL,
		n INTEGER NOT NULL,
		PRIMARY KEY (day, event, detail)
	)`,
	`CREATE TABLE IF NOT EXISTS analytics_salts (
		period TEXT PRIMARY KEY,
		salt TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS analytics_seen (
		scope TEXT NOT NULL,
		period TEXT NOT NULL,
		kind TEXT NOT NULL,
		code TEXT NOT NULL,
		PRIMARY KEY (scope, period, kind, code)
	)`,
	// its own table so the total never depends on rollups; code is hmac(alltime salt, student key)
	`CREATE TABLE IF NOT EXISTS analytics_students (
		code TEXT PRIMARY KEY,
		first_seen TEXT NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS analytics_active (
		code TEXT PRIMARY KEY,
		last_seen TEXT NOT NULL
	)`,
	'CREATE INDEX IF NOT EXISTS analytics_active_last_seen ON analytics_active (last_seen)',
	// school name next to the same hmac code as analytics_students, index covers the group by
	`CREATE TABLE IF NOT EXISTS analytics_schools (
		code TEXT PRIMARY KEY,
		school TEXT NOT NULL,
		last_seen TEXT NOT NULL
	)`,
	'CREATE INDEX IF NOT EXISTS analytics_schools_school ON analytics_schools (school, last_seen)'
];

const saltKey = (scope: AnalyticsScope, period: string) => `${scope}:${period}`;

export class SqlAnalyticsStore implements AnalyticsStore {
	readonly schema = MIGRATIONS;
	constructor(private readonly db: SqlDriver) {}

	async migrate(): Promise<void> {
		for (const sql of MIGRATIONS) await this.db.exec(sql);
	}

	increment(day: string, event: string, detail: string, n = 1): Promise<void> {
		return this.db.run(
			`INSERT INTO analytics_counts (day, event, detail, n) VALUES (?, ?, ?, ?)
			 ON CONFLICT (day, event, detail) DO UPDATE SET n = n + excluded.n`,
			[day, event, detail, n]
		);
	}

	async salt(scope: AnalyticsScope, period: string, fresh: string): Promise<string> {
		await this.db.run('INSERT OR IGNORE INTO analytics_salts (period, salt) VALUES (?, ?)', [saltKey(scope, period), fresh]);
		const row = await this.db.first<{ salt: string }>('SELECT salt FROM analytics_salts WHERE period = ?', [saltKey(scope, period)]);
		return row?.salt ?? fresh;
	}

	see(scope: AnalyticsScope, period: string, kind: string, code: string): Promise<void> {
		return this.db.run('INSERT OR IGNORE INTO analytics_seen (scope, period, kind, code) VALUES (?, ?, ?, ?)', [scope, period, kind, code]);
	}

	countSeen(scope: AnalyticsScope, period: string): Promise<Array<{ kind: string; n: number }>> {
		return this.db.all('SELECT kind, COUNT(*) AS n FROM analytics_seen WHERE scope = ? AND period = ? GROUP BY kind', [scope, period]);
	}

	openPeriods(): Promise<Array<{ scope: AnalyticsScope; period: string }>> {
		return this.db.all('SELECT DISTINCT scope, period FROM analytics_seen');
	}

	close(scope: AnalyticsScope, period: string, day: string): Promise<void> {
		return this.db.batch([
			{
				sql: `INSERT INTO analytics_counts (day, event, detail, n)
				      SELECT ?, 'unique', kind || ':' || ?, COUNT(*) FROM analytics_seen WHERE scope = ? AND period = ? GROUP BY kind
				      ON CONFLICT (day, event, detail) DO UPDATE SET n = n + excluded.n`,
				params: [day, scope, scope, period]
			},
			{ sql: 'DELETE FROM analytics_seen WHERE scope = ? AND period = ?', params: [scope, period] },
			{ sql: 'DELETE FROM analytics_salts WHERE period = ?', params: [saltKey(scope, period)] }
		]);
	}

	async addStudents(codes: readonly string[], day: string): Promise<void> {
		// chunked so one d1 batch never gets huge
		for (let i = 0; i < codes.length; i += 50)
			await this.db.batch(
				codes.slice(i, i + 50).map((code) => ({
					sql: 'INSERT OR IGNORE INTO analytics_students (code, first_seen) VALUES (?, ?)',
					params: [code, day]
				}))
			);
	}

	async countStudents(): Promise<number> {
		return (await this.db.first<{ n: number }>('SELECT COUNT(*) AS n FROM analytics_students'))?.n ?? 0;
	}

	// the where skips the row write when nothing changed
	touchActive(code: string, day: string): Promise<void> {
		return this.db.run(
			`INSERT INTO analytics_active (code, last_seen) VALUES (?, ?)
			 ON CONFLICT (code) DO UPDATE SET last_seen = excluded.last_seen
			 WHERE last_seen != excluded.last_seen`,
			[code, day]
		);
	}

	async countActive(fromDay: string): Promise<number> {
		return (await this.db.first<{ n: number }>('SELECT COUNT(*) AS n FROM analytics_active WHERE last_seen >= ?', [fromDay]))?.n ?? 0;
	}

	pruneActive(fromDay: string): Promise<void> {
		return this.db.run('DELETE FROM analytics_active WHERE last_seen < ?', [fromDay]);
	}

	touchSchool(code: string, school: string, day: string): Promise<void> {
		return this.db.run(
			`INSERT INTO analytics_schools (code, school, last_seen) VALUES (?, ?, ?)
			 ON CONFLICT (code) DO UPDATE SET school = excluded.school, last_seen = excluded.last_seen
			 WHERE school != excluded.school OR last_seen != excluded.last_seen`,
			[code, school, day]
		);
	}

	schoolCounts(weekFrom: string, monthFrom: string, limit: number): Promise<SchoolCount[]> {
		return this.db.all(
			`SELECT school, COUNT(*) AS allTime, SUM(last_seen >= ?) AS week, SUM(last_seen >= ?) AS month
			 FROM analytics_schools GROUP BY school ORDER BY allTime DESC, school LIMIT ?`,
			[weekFrom, monthFrom, limit]
		);
	}

	counts(fromDay: string, toDay: string): Promise<Array<{ day: string; event: string; detail: string; n: number }>> {
		return this.db.all('SELECT day, event, detail, n FROM analytics_counts WHERE day >= ? AND day <= ? ORDER BY day, event, detail', [fromDay, toDay]);
	}
}
