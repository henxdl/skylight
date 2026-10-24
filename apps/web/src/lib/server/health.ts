// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
export type OutageReason = 'db-quota' | 'db' | 'unknown';

export interface Outage {
	reason: OutageReason;
	retryAt: number | null;
}

export interface ProbeDb {
	prepare(sql: string): { first(): Promise<unknown> };
}

const MESSAGES: Record<OutageReason, string> = {
	'db-quota': 'Skylight is down for now.',
	db: "Skylight can't reach its database right now.",
	unknown: 'Skylight is having a problem on its end.'
};

const DAY_MS = 86_400_000;
const PROBE_TTL_MS = 30_000;
const PROBE_TIMEOUT_MS = 2000;
const RECENT_MS = 60_000;
// d1's enforcement has gaps, one pass doesn't end a block
const QUOTA_HOLD_MS = 300_000;
const MAX_NOTICE = 300;
// must read a row, a query that reads none passes during a block
const PROBE_SQL = 'SELECT id FROM users LIMIT 1';
const QUOTA = /daily|free tier|quota|\b(rows?|reads?|writes?)\b.*\b(limit|exceeded)\b|\bexceeded\b.*\b(rows?|reads?|writes?)\b/i;
const DB = /\bD1(_\w+)?\b|\bD1's\b|SQLITE_|no such table|database/i;
const EXPIRING = /^(\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:?\d{2}))\|(.*)$/s;

let recent: { outage: Outage; at: number } | null = null;
let probed: { outage: Outage | null; at: number } | null = null;

const textOf = (e: unknown): string => {
	if (!(e instanceof Error)) return String(e);
	return e.cause instanceof Error ? `${e.message} ${e.cause.message}` : e.message;
};

const nextUtcMidnight = (now: number): number => (Math.floor(now / DAY_MS) + 1) * DAY_MS;

export function classifyOutage(e: unknown, now: number): Outage {
	const txt = textOf(e);
	if (QUOTA.test(txt)) return { reason: 'db-quota', retryAt: nextUtcMidnight(now) };
	return { reason: DB.test(txt) ? 'db' : 'unknown', retryAt: null };
}

export const outageLine = (o: Outage): string => MESSAGES[o.reason];

export function retryAfterSeconds(o: Outage, now: number): number | null {
	return o.retryAt !== null && o.retryAt > now ? Math.ceil((o.retryAt - now) / 1000) : null;
}

export function noteOutage(outage: Outage, now: number): void {
	recent = { outage, at: now };
}

const expired = (o: Outage | null, now: number): boolean => o?.retryAt != null && o.retryAt <= now;

function recentOutage(now: number): Outage | null {
	if (!recent || expired(recent.outage, now)) return null;
	const hold = recent.outage.reason === 'db-quota' ? QUOTA_HOLD_MS : RECENT_MS;
	return now - recent.at < hold ? recent.outage : null;
}

async function probe(db: ProbeDb, now: number): Promise<Outage | null> {
	try {
		await Promise.race([
			db.prepare(PROBE_SQL).first(),
			new Promise((_, no) => setTimeout(() => no(new Error('D1 probe timed out')), PROBE_TIMEOUT_MS))
		]);
		return null;
	} catch (e) {
		const o = classifyOutage(e, now);
		return o.reason === 'unknown' ? { reason: 'db', retryAt: null } : o;
	}
}

// the probe can't see a write-only block, real failures still count
export async function checkHealth(db: ProbeDb | null, now: number): Promise<Outage | null> {
	if (db && (!probed || now - probed.at >= PROBE_TTL_MS || expired(probed.outage, now))) {
		probed = { outage: await probe(db, now), at: now };
		if (probed.outage?.reason === 'db-quota') noteOutage(probed.outage, now);
	}
	return (db && probed?.outage) || recentOutage(now);
}

export function parseNotice(raw: string | undefined, now: number): string | null {
	if (!raw) return null;
	const m = EXPIRING.exec(raw.trim());
	const until = m ? Date.parse(m[1]!) : NaN;
	if (Number.isFinite(until) && until <= now) return null;
	const txt = (Number.isFinite(until) ? m![2]! : raw).trim().slice(0, MAX_NOTICE);
	return txt || null;
}
