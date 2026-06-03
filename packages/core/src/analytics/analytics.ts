import type { AnalyticsStore } from '@skylight/ports';

// unique counts: hmac identity under a random per-period key so same person = same code within a period, then the key and codes get deleted on rollup

export type UniqueKind = 'student' | 'visitor';

// plano's timezone, so a school day doesn't split at 7pm the way UTC midnight would
const TIME_ZONE = 'America/Chicago';
const DAY_FORMAT = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

export function periodsAt(ms: number): { day: string; month: string } {
	const day = DAY_FORMAT.format(new Date(ms));
	return { day, month: day.slice(0, 7) };
}

export interface AnalyticsRow {
	day: string;
	event: string;
	detail: string;
	n: number;
}

export interface AnalyticsReport {
	from: string;
	to: string;
	rows: AnalyticsRow[];
	live: { day: string; month: string; today: Record<UniqueKind, number>; thisMonth: Record<UniqueKind, number> };
}




export class Analytics {
	constructor(
		private readonly store: AnalyticsStore,
		private readonly now: () => number = Date.now
	) {}

	count(event: string, detail = ''): Promise<void> {
		return this.store.increment(periodsAt(this.now()).day, event, detail);
	}



}
