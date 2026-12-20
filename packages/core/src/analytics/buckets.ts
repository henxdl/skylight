// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import type { ChangeSet } from '../changes/diff.js';

// timings only ever reach the counts table as one of these labels, never as a raw number
export const MS_BUCKETS = {
	first: [10_000, 30_000, 60_000, 180_000],
	login: [5000, 10_000, 20_000, 40_000, 80_000],
	sync: [5000, 10_000, 20_000, 40_000, 80_000],
	api: [1000, 2000, 5000, 10_000],
	dwell: [5000, 30_000, 120_000, 600_000],
	open: [60_000, 600_000, 3_600_000, 21_600_000, 86_400_000]
} as const satisfies Record<string, readonly number[]>;
export type MsBucketSet = keyof typeof MS_BUCKETS;

const COUNT_EDGES = [1, 2, 6, 21] as const;

function fmtMs(ms: number): string {
	if (ms < 60_000) return `${ms / 1000}s`;
	if (ms < 3_600_000) return `${ms / 60_000}m`;
	if (ms < 86_400_000) return `${ms / 3_600_000}h`;
	return `${ms / 86_400_000}d`;
}

const UNITS = [
	['d', 86_400_000],
	['h', 3_600_000],
	['m', 60_000],
	['s', 1000]
] as const;

// stored keys keep fmtMs's form (80s is "<1.3333333333333333m"), only the display rounds to a whole unit
export function bucketLabel(key: string): string {
	const m = /^(<?)([\d.]+)([smhd])(\+?)$/.exec(key);
	if (!m) return key;
	const ms = Math.round(Number(m[2]) * UNITS.find((u) => u[0] === m[3])![1]);
	const [u, size] = UNITS.find(([, size]) => ms % size === 0) ?? ['s', 1000];
	return `${m[1]}${u === 's' ? Math.round(ms / 1000) : ms / size}${u}${m[4]}`;
}

export function msBuckets(set: MsBucketSet): string[] {
	const edges = MS_BUCKETS[set];
	return [...edges.map((e) => `<${fmtMs(e)}`), `${fmtMs(edges.at(-1)!)}+`];
}

export function msBucket(set: MsBucketSet, ms: number): string {
	const edges = MS_BUCKETS[set];
	const i = edges.findIndex((e) => ms < e);
	return msBuckets(set)[i < 0 ? edges.length : i]!;
}

export const COUNT_BUCKETS = ['0', '1', '2-5', '6-20', '21+'] as const;

export function countBucket(n: number): string {
	const i = COUNT_EDGES.findIndex((e) => n < e);
	return COUNT_BUCKETS[i < 0 ? COUNT_EDGES.length : i]!;
}

const DOW = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export const WEEKDAYS: readonly string[] = DOW;

const CLOCK = new Intl.DateTimeFormat('en-US', {
	timeZone: 'America/Chicago',
	weekday: 'short',
	hour: '2-digit',
	hourCycle: 'h23'
});

// plano's weekday and hour, '07' style so details sort
export function clockAt(ms: number): { dow: string; hour: string } {
	const parts = CLOCK.formatToParts(new Date(ms));
	const wd = (parts.find((p) => p.type === 'weekday')?.value ?? '').toLowerCase();
	const hour = (parts.find((p) => p.type === 'hour')?.value ?? '00').padStart(2, '0');
	return { dow: DOW.find((d) => wd.startsWith(d)) ?? 'mon', hour };
}

export function newGradeCount(set: ChangeSet | null | undefined): number {
	let n = 0;
	for (const e of set?.events ?? []) n += e.type === 'grade' ? e.items.length : e.type === 'exam' ? 1 : 0;
	return n;
}
