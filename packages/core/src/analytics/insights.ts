// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { periodsAt, weekOf, type AnalyticsReport, type AnalyticsRow } from './analytics.js';
import { COUNT_BUCKETS, WEEKDAYS, msBuckets } from './buckets.js';
import { PHONE_STEPS, POPUPS, type PhoneStep } from './client.js';

export interface FunnelStep {
	step: string;
	n: number;
	rate: number | null;
}

export interface Cohort {
	week: string;
	size: number;
	// weeks after signup -> share still active, null while that week hasn't come yet
	ret: Record<number, number | null>;
}

export interface BucketRow {
	key: string;
	n: number;
	buckets: Record<string, number>;
}

export interface Insights {
	usage: { dau: number | null; wau: number; mau: number; stickiness: number | null };
	active: { display: Record<string, number>; device: Record<string, number>; mode: Record<string, number> };
	funnel: FunnelStep[];
	phone: FunnelStep[];
	sample: { started: number; converted: number; rate: number | null };
	login: { ok: number; okRetry: number; gaveUp: number };
	firstGrades: Array<{ bucket: string; n: number }>;
	cohorts: Cohort[];
	sync: {
		ok: number;
		failed: number;
		rate: number | null;
		ms: BucketRow[];
		codes: Array<{ key: string; n: number }>;
		hours: number[];
	};
	loginTiming: { ms: Array<{ bucket: string; n: number }>; codes: Array<{ key: string; n: number }> };
	slow: BucketRow[];
	clientErrors: Array<{ key: string; n: number }>;
	dwell: BucketRow[];
	courseOpens: Array<{ key: string; n: number }>;
	push: { perm: Record<string, number>; opens: Array<{ bucket: string; n: number }>; delivered: number };
	popups: Array<{ name: string; act: number; dismiss: number; never: number }>;
	feedbackSent: number;
	releaseSeen: number;
	cron: { runs: number; grades: Array<{ bucket: string; n: number }>; outageMinutes: number; outageUsers: number };
	// weekday (mon first) by hour in plano, counts of new grades
	gradesAt: number[][];
	gradeLevels: Array<{ level: number; n: number }>;
}

export const RETENTION_WEEKS = [1, 2, 4, 8] as const;
const DAY_MS = 86_400_000;
const COHORT = /^c(\d{4}-\d{2}-\d{2})$/;
const LEVEL = /^g(\d{1,2})$/;
const MAX_COHORT_WEEKS = 12;
const PHONE_NAMES: Record<PhoneStep, string> = {
	'prompt-shown': 'Prompt shown',
	'qr-shown': 'QR code shown',
	'qr-redeemed': 'Signed in on phone',
	installed: 'Installed',
	'push-on': 'Alerts on'
};

const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T12:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

// the signup week rides along as a unique kind, so retention needs no identity beyond the per-week codes
export function cohortKind(createdAt: number, now: number): string | null {
	const signup = weekOf(periodsAt(createdAt).day);
	if (signup < addDays(weekOf(periodsAt(now).day), -7 * MAX_COHORT_WEEKS)) return null;
	return `c${signup}`;
}

const rate = (n: number, d: number): number | null => (d > 0 ? n / d : null);
const chain = (steps: ReadonlyArray<[string, number]>): FunnelStep[] => steps.map(([step, n], i) => ({ step, n, rate: i === 0 ? null : rate(n, steps[i - 1]![1]) }));
const bump = (m: Map<string, number>, k: string, n: number) => m.set(k, (m.get(k) ?? 0) + n);
const ranked = (m: Map<string, number>) => [...m].map(([key, n]) => ({ key, n })).sort((a, b) => b.n - a.n || a.key.localeCompare(b.key));
const inOrder = (labels: readonly string[], m: Map<string, number>) => labels.map((bucket) => ({ bucket, n: m.get(bucket) ?? 0 }));

// "<key>:<bucket>" rows, split on the last colon since route ids never contain one
function bucketRows(m: Map<string, number>): BucketRow[] {
	const out = new Map<string, BucketRow>();
	for (const [detail, n] of m) {
		const i = detail.lastIndexOf(':');
		if (i <= 0) continue;
		const key = detail.slice(0, i);
		const r = out.get(key) ?? { key, n: 0, buckets: {} };
		r.n += n;
		r.buckets[detail.slice(i + 1)] = (r.buckets[detail.slice(i + 1)] ?? 0) + n;
		out.set(key, r);
	}
	return [...out.values()].sort((a, b) => b.n - a.n || a.key.localeCompare(b.key));
}

function cohorts(rows: readonly AnalyticsRow[], report: AnalyticsReport): Cohort[] {
	const now = weekOf(report.live.day);
	const grid = new Map<string, Map<string, number>>();
	const put = (signup: string, active: string, n: number) => {
		const g = grid.get(signup) ?? new Map<string, number>();
		g.set(active, n);
		grid.set(signup, g);
	};
	for (const r of rows) {
		if (r.event !== 'unique' || !r.detail.endsWith(':week')) continue;
		const m = COHORT.exec(r.detail.slice(0, -5));
		if (m) put(m[1]!, r.day, r.n);
	}
	for (const [kind, n] of Object.entries(report.live.kinds.week)) {
		const m = COHORT.exec(kind);
		if (m) put(m[1]!, now, n);
	}
	const out: Cohort[] = [];
	for (const [week, g] of grid) {
		const size = g.get(week) ?? 0;
		if (size === 0) continue;
		const ret: Record<number, number | null> = {};
		for (const k of RETENTION_WEEKS) {
			const at = addDays(week, 7 * k);
			ret[k] = at > now ? null : (g.get(at) ?? 0) / size;
		}
		out.push({ week, size, ret });
	}
	return out.sort((a, b) => b.week.localeCompare(a.week));
}

export function summarizeInsights(report: AnalyticsReport): Insights {
	const rows = report.rows.filter((r) => r.day >= report.from);
	const ev = new Map<string, Map<string, number>>();
	for (const r of rows) {
		const m = ev.get(r.event) ?? new Map<string, number>();
		bump(m, r.detail, r.n);
		ev.set(r.event, m);
	}
	const of = (event: string) => ev.get(event) ?? new Map<string, number>();
	const get = (event: string, detail: string) => of(event).get(detail) ?? 0;

	const days = rows.filter((r) => r.event === 'unique' && r.detail === 'student:day' && r.day < report.live.day);
	const dau = days.length ? days.reduce((a, r) => a + r.n, 0) / days.length : null;
	const mau = report.live.activeStudents;

	const active = { display: {} as Record<string, number>, device: {} as Record<string, number>, mode: {} as Record<string, number> };
	for (const [detail, n] of of('active')) {
		const [display, device, mode] = detail.split(':');
		if (!display || !device || !mode) continue;
		active.display[display] = (active.display[display] ?? 0) + n;
		active.device[device] = (active.device[device] ?? 0) + n;
		active.mode[mode] = (active.mode[mode] ?? 0) + n;
	}

	const steps: Array<[string, number]> = [
		['Landing page', get('pageview', '/(site)')],
		['Sign-up page', get('pageview', '/app/signup')],
		['Sign-up sent', get('funnel', 'signup-submit')],
		['Account made', get('funnel', 'signup-ok') + get('funnel', 'signup-ok-sample')],
		['First grades', get('funnel', 'first-grades')],
		['Tour started', get('tour', 'start')],
		['Tour done', get('tour', 'done')]
	];
	const funnel = chain(steps);
	const phone = chain(PHONE_STEPS.map((k): [string, number] => [PHONE_NAMES[k], get('phone', k)]));
	const started = get('funnel', 'sample');
	const converted = get('funnel', 'signup-ok-sample');

	const syncMs = bucketRows(of('sync-ms'));
	const ok = syncMs.reduce((a, r) => a + r.n, 0);
	const codes = new Map<string, number>();
	const hours = Array.from({ length: 24 }, () => 0);
	let failed = 0;
	for (const [detail, n] of of('sync-fail')) {
		const p = detail.split(':');
		if (p.length !== 3) continue;
		failed += n;
		bump(codes, `${p[0]}:${p[1]}`, n);
		const h = Number(p[2]);
		if (Number.isInteger(h) && h >= 0 && h < 24) hours[h]! += n;
	}
	const loginCodes = new Map<string, number>();
	for (const [detail, n] of of('login-fail')) bump(loginCodes, detail.split(':')[0] ?? '', n);

	const gradesAt = WEEKDAYS.map(() => Array.from({ length: 24 }, () => 0));
	for (const [detail, n] of of('grades-at')) {
		const [d, h] = detail.split(':');
		const di = WEEKDAYS.indexOf(d ?? '');
		const hi = Number(h);
		if (di >= 0 && Number.isInteger(hi) && hi >= 0 && hi < 24) gradesAt[di]![hi]! += n;
	}

	const levels = new Map<number, number>();
	for (const [kind, n] of Object.entries(report.live.kinds.week)) {
		const m = LEVEL.exec(kind);
		if (m) levels.set(Number(m[1]), n);
	}
	const levelRows = rows.filter((r) => r.event === 'unique' && r.detail.endsWith(':week') && LEVEL.test(r.detail.slice(0, -5)));
	const lastLevels = levelRows.at(-1)?.day;
	if (levels.size === 0) for (const r of levelRows) if (r.day === lastLevels) levels.set(Number(LEVEL.exec(r.detail.slice(0, -5))![1]), r.n);

	const outageDays = rows.filter((r) => r.event === 'unique' && r.detail === 'outage:day' && r.day < report.live.day);

	return {
		usage: { dau, wau: report.live.weekStudents, mau, stickiness: dau == null ? null : rate(dau, mau) },
		active,
		funnel,
		phone,
		sample: { started, converted, rate: rate(converted, started) },
		login: { ok: get('funnel', 'login-ok'), okRetry: get('funnel', 'login-ok-retry'), gaveUp: get('funnel', 'login-gave-up') },
		firstGrades: inOrder(msBuckets('first'), of('first-grades')),
		cohorts: cohorts(report.rows, report),
		sync: { ok, failed, rate: rate(ok, ok + failed), ms: syncMs, codes: ranked(codes), hours },
		loginTiming: { ms: inOrder(msBuckets('login'), of('login-ms')), codes: ranked(loginCodes) },
		slow: bucketRows(of('api-slow')),
		clientErrors: ranked(of('client-error')),
		dwell: bucketRows(of('dwell')),
		courseOpens: ranked(of('course-open')),
		push: { perm: Object.fromEntries(of('push-perm')), opens: inOrder(msBuckets('open'), of('push-open')), delivered: get('push', 'delivered') },
		popups: POPUPS.map((name) => ({ name, act: get('popup', `${name}:act`), dismiss: get('popup', `${name}:dismiss`), never: get('popup', `${name}:never`) })),
		feedbackSent: get('feedback', 'sent'),
		releaseSeen: get('release', 'seen'),
		cron: {
			runs: get('cron', 'run'),
			grades: inOrder(COUNT_BUCKETS.slice(1), of('cron-grades')),
			outageMinutes: get('outage', 'minutes'),
			outageUsers: outageDays.reduce((a, r) => a + r.n, 0) + (report.live.kinds.day.outage ?? 0)
		},
		gradesAt,
		gradeLevels: [...levels].map(([level, n]) => ({ level, n })).sort((a, b) => a.level - b.level)
	};
}
