// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// which class the student is in right now, from the hard-coded bell schedules in bells.json and the period in each grid class label
import { schoolYearOf, weekdayRotationCode, type Snapshot } from '@skylight/core';
import { classIn } from './derive';
import bells from './bells.json';

// plano isd splits high school in two: grades 9-10 at a high school, 11-12 at a senior high
type Level = 'middle' | 'high' | 'senior';

interface BellPeriod {
	period: string;
	start: string; // 24h hh:mm, district time
	end: string;
}

// periods split by lunch are left out on purpose, no window means the readout turns off for them
// (middle school 4th and 5th differ by grade and lunch, so they have none)
interface BellSchool {
	name: string;
	level: Level;
	periods: BellPeriod[];
}

interface Window {
	period: string;
	s: number; // minutes after midnight, district time
	e: number;
}

export interface BellNow {
	period: string;
	course: string;
	left: number; // whole minutes, rounded up so the last minute reads 1 not 0
	secs: number;
	frac: number; // 0..1 through the period
	gone: number;
	ends: string; // clock time the period ends, like 9:53 AM
	approx: boolean; // school not pinned down, times are what every listed school of that level agrees on
	first: boolean;
	last: boolean;
}

export interface BellPassing {
	period: string;
	next: string;
	left: number;
	secs: number;
	frac: number;
	starts: string;
	approx: boolean;
}

const SCHOOLS = bells.schools as Record<string, BellSchool>;
const DISTRICT_TZ = 'America/Chicago';
// a school whose bells aren't known gets each period every listed school of its level has within this many minutes,
// narrowed to the latest start and earliest end, so the readout can start late or stop early but never runs long
const SLACK_MIN = 6;
// widest real gap in bells.json is 15, lunch 60+, a free about 50
const MAX_PASSING_MIN = 15;

const mins = (hm: string): number => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
const windows = (ps: readonly BellPeriod[]): Window[] => ps.map((p) => ({ period: p.period, s: mins(p.start), e: mins(p.end) }));

// 'Plano West Senior High - 010', 'Jasper High (8/11/2026)', 'Plano Sr. High School' -> 'plano west', 'jasper', 'plano'
const canon = (s: string): string =>
	s
		.toLowerCase()
		.replace(/\(.*?\)|\s-\s.*$/g, ' ')
		.replace(/[^a-z ]/g, ' ')
		.replace(/\b(senior|sr|high|school|hs)\b/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const levelOf = (grade: number): Level | null => (grade >= 11 ? 'senior' : grade >= 9 ? 'high' : null);

// minutes after midnight to 12h with am/pm, already district time so no zone math
const fmtClock = (m: number): string => {
	const h = Math.floor(m / 60);
	return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

// date and time of day both in district time, a browser in another zone would otherwise be off by its offset
const PARTS = new Intl.DateTimeFormat('en-CA', {
	timeZone: DISTRICT_TZ,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	second: '2-digit',
	hourCycle: 'h23'
});
function districtClock(at: Date): { date: string; t: number } {
	const p = Object.fromEntries(PARTS.formatToParts(at).map((x) => [x.type, x.value]));
	return { date: `${p.year}-${p.month}-${p.day}`, t: Number(p.hour) * 60 + Number(p.minute) + Number(p.second) / 60 };
}

function consensus(pool: readonly BellSchool[]): Window[] {
	const out: Window[] = [];
	for (const p of pool[0]?.periods ?? []) {
		const all = pool.map((sch) => sch.periods.find((q) => q.period === p.period));
		if (all.some((q) => !q)) continue;
		const ss = all.map((q) => mins(q!.start));
		const es = all.map((q) => mins(q!.end));
		if (Math.max(...ss) - Math.min(...ss) > SLACK_MIN || Math.max(...es) - Math.min(...es) > SLACK_MIN) continue;
		out.push({ period: p.period, s: Math.max(...ss), e: Math.min(...es) });
	}
	return out;
}

// the school comes from academic history, which only lists the current year once its first grades post (and the
// cached copy can lag that), so 10th and 12th graders fall back to last year's school when its level still fits,
// and anyone else to the windows every school of their level agrees on. levels follow gradeLevel, else the name
function bellsFor(snap: Snapshot, date: string): { periods: Window[]; approx: boolean } | null {
	const year = schoolYearOf(date);
	const prev = `${Number(year.slice(0, 4)) - 1}-${year.slice(0, 4)}`;
	const terms = snap.academicHistory?.terms ?? [];
	const cur = terms.find((t) => t.schoolYear === year);
	const hit = cur ? SCHOOLS[canon(cur.school)] : undefined;
	if (hit) return { periods: windows(hit.periods), approx: false };
	if ((snap.gradeLevel != null && snap.gradeLevel < 9) || (cur && /\bmiddle\b/i.test(cur.school))) {
		// a campus we don't have isn't guessed at, but 7th and 8th graders stay where they were
		const old = !cur ? SCHOOLS[canon(terms.find((t) => t.schoolYear === prev)?.school ?? '')] : undefined;
		return old?.level === 'middle' ? { periods: windows(old.periods), approx: false } : null;
	}
	const level = snap.gradeLevel != null ? levelOf(snap.gradeLevel) : cur ? (/\b(senior|sr)\b/i.test(cur.school) ? 'senior' : 'high') : null;
	const last = terms.find((t) => t.schoolYear === prev);
	const kept = !cur && last ? SCHOOLS[canon(last.school)] : undefined;
	if (kept && kept.level === level) return { periods: windows(kept.periods), approx: false };
	const pool = Object.values(SCHOOLS).filter((sch) => sch.level !== 'middle' && (!level || sch.level === level));
	return { periods: consensus(pool), approx: true };
}

function myDay(snap: Snapshot, at: Date): { t: number; mine: (Window & { course: string })[]; approx: boolean } | null {
	const { date, t } = districtClock(at);
	// holidays aren't known, so a day off on a weekday still gets a readout
	if (!weekdayRotationCode(date)) return null;
	const bells = bellsFor(snap, date);
	if (!bells) return null;
	const mine = bells.periods.flatMap((w) => {
		const c = classIn(snap, w.period, date);
		return c ? [{ ...w, course: c.name }] : [];
	});
	return { t, mine, approx: bells.approx };
}

const secsTo = (end: number, t: number): number => Math.max(1, Math.round((end - t) * 60));
export const shortLeft = (secs: number): { n: number; unit: string } =>
	secs < 60 ? { n: secs, unit: 'sec' } : { n: Math.ceil(secs / 60), unit: 'min' };

// null outside school hours, between periods, on weekends, or when no class is in that period
export function bellNow(snap: Snapshot, at: Date): BellNow | null {
	const day = myDay(snap, at);
	if (!day) return null;
	const { t, mine, approx } = day;
	const i = mine.findIndex((w) => t >= w.s && t < w.e);
	const w = mine[i];
	if (!w) return null;
	return {
		period: w.period,
		course: w.course,
		left: Math.max(1, Math.ceil(w.e - t)),
		secs: secsTo(w.e, t),
		frac: (t - w.s) / (w.e - w.s),
		gone: t - w.s,
		ends: fmtClock(w.e),
		approx,
		first: i === 0,
		last: i === mine.length - 1
	};
}

export function passingNow(snap: Snapshot, at: Date): BellPassing | null {
	const day = myDay(snap, at);
	if (!day) return null;
	const { t, mine, approx } = day;
	const i = mine.findIndex((w) => t < w.s);
	const prev = mine[i - 1];
	const w = mine[i];
	if (!prev || !w || t < prev.e || w.s - prev.e > MAX_PASSING_MIN) return null;
	return {
		period: w.period,
		next: w.course,
		left: Math.max(1, Math.ceil(w.s - t)),
		secs: secsTo(w.s, t),
		frac: (t - prev.e) / (w.s - prev.e),
		starts: fmtClock(w.s),
		approx
	};
}
