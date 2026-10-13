// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import type { AnalyticsScope, AnalyticsStore, BackgroundCounts } from '@skylight/ports';
import { toB64Url } from '../crypto/bytes.js';

// unique counts: hmac identity under a random per-period key so same person = same code within a period, then the key and codes get deleted on rollup

// mobile is a subset of student: the same people, counted again when they open the app on a phone
export type UniqueKind = 'student' | 'visitor' | 'mobile';
const KINDS = new Set<string>(['student', 'visitor', 'mobile']);

// plano's timezone, so a school day doesn't split at 7pm the way UTC midnight would
const TIME_ZONE = 'America/Chicago';
const DAY_FORMAT = new Intl.DateTimeFormat('en-CA', {
	timeZone: TIME_ZONE,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit'
});

export function periodsAt(ms: number): { day: string; month: string } {
	const day = DAY_FORMAT.format(new Date(ms));
	return { day, month: day.slice(0, 7) };
}

// weeks run monday to sunday and are named by their monday, which is also the day a closed week's count is filed under
export function weekOf(day: string): string {
	const t = Date.parse(`${day}T12:00:00Z`);
	return new Date(t - ((new Date(t).getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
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
	live: {
		day: string;
		month: string;
		week: string;
		today: Record<UniqueKind, number>;
		thisWeek: Record<UniqueKind, number>;
		thisMonth: Record<UniqueKind, number>;
		allTime: Record<UniqueKind, number>;
	};
	// current, not per period: the admin api fills it from the account store, analytics never reads accounts
	background: BackgroundCounts | null;
}

const utf8 = new TextEncoder();

function randomKey(): string {
	return toB64Url(crypto.getRandomValues(new Uint8Array(32)));
}

async function codeFor(key: string, kind: UniqueKind, who: string): Promise<string> {
	const hmac = await crypto.subtle.importKey(
		'raw',
		utf8.encode(key),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	const mac = new Uint8Array(
		await crypto.subtle.sign('HMAC', hmac, utf8.encode(`${kind}\u0000${who}`))
	);
	return toB64Url(mac.slice(0, 16));
}

export class Analytics {
	constructor(
		private readonly store: AnalyticsStore,
		private readonly now: () => number = Date.now,
		// student identities that existed before the all-time set did, seeded in once on first report
		private readonly known?: () => Promise<readonly string[]>
	) {}

	// the all-time set only started filling when it shipped, so earlier signups who haven't opened the app
	// since were missing; every existing account is a student, so seed them (same hmac, later visits dedupe)
	async #backfill(): Promise<void> {
		if (!this.known) return;
		// the salt row doubles as a done marker: only the call that inserts it gets its own value back
		const mark = randomKey();
		if ((await this.store.salt('alltime', 'backfill', mark)) !== mark) return;
		const key = await this.store.salt('alltime', 'all', randomKey());
		const codes = await Promise.all(
			(await this.known()).filter(Boolean).map((who) => codeFor(key, 'student', who))
		);
		await this.store.seeAll('alltime', 'all', 'student', codes);
	}

	count(event: string, detail = '', n = 1): Promise<void> {
		return this.store.increment(periodsAt(this.now()).day, event, detail, n);
	}

	async seen(kind: UniqueKind, who: string): Promise<void> {
		if (!who) return;
		const { day, month } = periodsAt(this.now());
		// alltime keeps one salt forever to dedupe across time, so rollup() must never close it
		for (const [scope, period] of [
			['day', day],
			['week', weekOf(day)],
			['month', month],
			['alltime', 'all']
		] as const) {
			const key = await this.store.salt(scope, period, randomKey());
			await this.store.see(scope, period, kind, await codeFor(key, kind, who));
		}
	}

	async rollup(): Promise<void> {
		const { day, month } = periodsAt(this.now());
		for (const { scope, period } of await this.store.openPeriods()) {
			if (scope === 'alltime') continue;
			const current = scope === 'day' ? day : scope === 'week' ? weekOf(day) : month;
			if (period === current) continue;
			await this.store.close(scope, period, scope === 'month' ? `${period}-01` : period);
		}
	}

	async report(days = 30): Promise<AnalyticsReport> {
		await this.rollup();
		await this.#backfill();
		const now = this.now();
		const { day, month } = periodsAt(now);
		const from = periodsAt(now - (days - 1) * 86_400_000).day;
		const live = async (scope: AnalyticsScope, period: string) => {
			const out: Record<UniqueKind, number> = { student: 0, visitor: 0, mobile: 0 };
			for (const { kind, n } of await this.store.countSeen(scope, period))
				if (KINDS.has(kind)) out[kind as UniqueKind] = n;
			return out;
		};
		// pre-all-time guests can't be recovered by identity, so the busiest closed month is a floor for the total
		const allTime = await live('alltime', 'all');
		for (const r of await this.store.counts('1970-01-01', day))
			if (r.event === 'unique' && r.detail === 'student:month')
				allTime.student = Math.max(allTime.student, r.n);
		return {
			from,
			to: day,
			rows: await this.store.counts(`${from.slice(0, 7)}-01`, day),
			live: {
				day,
				month,
				week: weekOf(day),
				today: await live('day', day),
				thisWeek: await live('week', weekOf(day)),
				thisMonth: await live('month', month),
				allTime
			},
			background: null
		};
	}
}
