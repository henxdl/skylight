import type { AnalyticsScope, AnalyticsStore, SqlDriver } from '@skylight/ports';

const MIGRATIONS = [
	`CREATE TABLE IF NOT EXISTS analytics_counts (
		day TEXT NOT NULL,
		event TEXT NOT NULL,
		detail TEXT NOT NULL,
		n INTEGER NOT NULL,
		PRIMARY KEY (day, event, detail)
	)`,
];


export class SqlAnalyticsStore implements AnalyticsStore {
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






	counts(fromDay: string, toDay: string): Promise<Array<{ day: string; event: string; detail: string; n: number }>> {
		return this.db.all('SELECT day, event, detail, n FROM analytics_counts WHERE day >= ? AND day <= ? ORDER BY day, event, detail', [fromDay, toDay]);
	}
}
