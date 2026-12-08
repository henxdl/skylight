// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import type { AnalyticsScope, AnalyticsStore, BackgroundCounts, SchoolCount, ThemeCount } from '@skylight/ports';
import { toB64Url } from '../crypto/bytes.js';

// unique counts: hmac identity under a random per-period key so same person = same code within a period, then the key and codes get deleted on rollup

// mobile is a subset of student: the same people, counted again when they open the app on a phone
export type UniqueKind = 'student' | 'visitor' | 'mobile' | 'dopamine';
const KINDS = new Set<string>(['student', 'visitor', 'mobile', 'dopamine']);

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
		today: Record<UniqueKind, number>;
		thisMonth: Record<UniqueKind, number>;
		allTime: Record<UniqueKind, number>;
		// students active in the last ACTIVE_DAYS days, today included
		activeStudents: number;
		// students active in the last 7 days, today included
		weekStudents: number;
		kinds: { day: Record<string, number>; week: Record<string, number> };
	};
	schools: SchoolCount[];
	// current, not per period: the admin api fills it from the account store, analytics never reads accounts
	background: BackgroundCounts | null;
	// accounts only, a device-only theme never leaves the browser
	themes: ThemeCount[] | null;
}

const ACTIVE_DAYS = 30;
const WEEK_DAYS = 7;
const MAX_SCHOOLS = 25;
const MAX_SCHOOL_LEN = 60;
const BREAKDOWN = /^[a-z][a-z0-9-]{0,23}$/;

// 'Plano West Senior High - 010' -> 'plano west senior high'
export function schoolKey(name: string | null | undefined): string | null {
	const key = (name ?? '')
		.toLowerCase()
		.replace(/\(.*?\)|\s-\s.*$/g, ' ')
		.replace(/[^a-z ]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, MAX_SCHOOL_LEN);
	return key || null;
}

const utf8 = new TextEncoder();

function randomKey(): string {
	return toB64Url(crypto.getRandomValues(new Uint8Array(32)));
}

async function codeFor(key: string, kind: string, who: string): Promise<string> {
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
		// student identities of existing accounts, seeded into the all-time table once on first report
		private readonly known?: () => Promise<readonly string[]>
	) {}

	// accounts from before the table get seeded once, later signups and logins dedupe
	async #backfill(): Promise<void> {
		if (!this.known) return;
		// the salt row doubles as a done marker: only the call that inserts it gets its own value back
		const mark = randomKey();
		if ((await this.store.salt('alltime', 'students-backfill', mark)) !== mark) return;
		const key = await this.store.salt('alltime', 'all', randomKey());
		const codes = await Promise.all(
			(await this.known()).filter(Boolean).map((who) => codeFor(key, 'student', who))
		);
		await this.store.addStudents(codes, periodsAt(this.now()).day);
	}

	// insert-or-ignore on its own table so repeat signups and logins change nothing
	async student(who: string, school?: string | null): Promise<void> {
		if (!who) return;
		const key = await this.store.salt('alltime', 'all', randomKey());
		const code = await codeFor(key, 'student', who);
		const { day } = periodsAt(this.now());
		await this.store.addStudents([code], day);
		await this.store.touchActive(code, day);
		const sk = schoolKey(school);
		if (sk) await this.store.touchSchool(code, sk, day);
	}

	count(event: string, detail = '', n = 1): Promise<void> {
		return this.store.increment(periodsAt(this.now()).day, event, detail, n);
	}

	async seen(kind: UniqueKind, who: string, school?: string | null): Promise<void> {
		if (!who) return;
		const { day, month } = periodsAt(this.now());
		const scopes: Array<[AnalyticsScope, string]> = [
			['day', day],
			['week', weekOf(day)],
			['month', month]
		];
		// alltime keeps one salt forever to dedupe across time, so rollup() must never close it;
		// students have their own all-time table instead
		if (kind === 'student') await this.student(who, school);
		else scopes.push(['alltime', 'all']);
		for (const [scope, period] of scopes) {
			const key = await this.store.salt(scope, period, randomKey());
			await this.store.see(scope, period, kind, await codeFor(key, kind, who));
		}
	}

	// one scope only, for breakdowns that roll up into rows like 'unique c2026-12-07:week'
	async seenIn(scope: 'day' | 'week', kind: string, who: string): Promise<void> {
		if (!who || !BREAKDOWN.test(kind) || KINDS.has(kind)) return;
		const { day } = periodsAt(this.now());
		const period = scope === 'day' ? day : weekOf(day);
		const key = await this.store.salt(scope, period, randomKey());
		await this.store.see(scope, period, kind, await codeFor(key, kind, who));
	}

	#activeFrom(days = ACTIVE_DAYS): string {
		return periodsAt(this.now() - (days - 1) * 86_400_000).day;
	}

	async rollup(): Promise<void> {
		const { day, month } = periodsAt(this.now());
		await this.store.pruneActive(this.#activeFrom());
		for (const { scope, period } of await this.store.openPeriods()) {
			if (scope === 'alltime') continue;
			const current = scope === 'day' ? day : scope === 'week' ? weekOf(day) : month;
			if (period === current) continue;
			await this.store.close(scope, period, scope === 'month' ? `${period}-01` : period);
		}
	}

	// days 0 is all time, from the first day with any count
	async report(days = 30): Promise<AnalyticsReport> {
		await this.rollup();
		await this.#backfill();
		const now = this.now();
		const { day, month } = periodsAt(now);
		const all = days <= 0;
		const rows = await this.store.counts(all ? '0000-01-01' : `${periodsAt(now - (days - 1) * 86_400_000).day.slice(0, 7)}-01`, day);
		const from = all ? (rows[0]?.day ?? day) : periodsAt(now - (days - 1) * 86_400_000).day;
		const kinds = { day: {} as Record<string, number>, week: {} as Record<string, number> };
		const live = async (scope: AnalyticsScope, period: string) => {
			const out: Record<UniqueKind, number> = { student: 0, visitor: 0, mobile: 0, dopamine: 0 };
			for (const { kind, n } of await this.store.countSeen(scope, period)) {
				if (KINDS.has(kind)) out[kind as UniqueKind] = n;
				if (scope === 'day' || scope === 'week') kinds[scope][kind] = n;
			}
			return out;
		};
		const allTime = await live('alltime', 'all');
		await live('week', weekOf(day));
		allTime.student = await this.store.countStudents();
		return {
			from,
			to: day,
			rows,
			live: {
				day,
				month,
				today: await live('day', day),
				thisMonth: await live('month', month),
				allTime,
				activeStudents: await this.store.countActive(this.#activeFrom()),
				weekStudents: await this.store.countActive(this.#activeFrom(WEEK_DAYS)),
				kinds
			},
			schools: await this.store.schoolCounts(this.#activeFrom(WEEK_DAYS), this.#activeFrom(), MAX_SCHOOLS),
			background: null,
			themes: null
		};
	}
}
