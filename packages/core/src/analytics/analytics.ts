// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import type { AnalyticsScope, AnalyticsStore } from '@skylight/ports';
import { toB64Url } from '../crypto/bytes.js';

// unique counts: hmac identity under a random per-period key so same person = same code within a period, then the key and codes get deleted on rollup

export type UniqueKind = 'student' | 'visitor';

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
		today: Record<UniqueKind, number>;
		thisMonth: Record<UniqueKind, number>;
		allTime: Record<UniqueKind, number>;
	};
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
			if (period === (scope === 'day' ? day : month)) continue;
			await this.store.close(scope, period, scope === 'day' ? period : `${period}-01`);
		}
	}

	async report(days = 30): Promise<AnalyticsReport> {
		await this.rollup();
		await this.#backfill();
		const now = this.now();
		const { day, month } = periodsAt(now);
		const from = periodsAt(now - (days - 1) * 86_400_000).day;
		const live = async (scope: AnalyticsScope, period: string) => {
			const out: Record<UniqueKind, number> = { student: 0, visitor: 0 };
			for (const { kind, n } of await this.store.countSeen(scope, period))
				if (kind === 'student' || kind === 'visitor') out[kind] = n;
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
				today: await live('day', day),
				thisMonth: await live('month', month),
				allTime
			}
		};
	}
}
