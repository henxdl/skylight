// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// which class the student is in right now, from the hard-coded bell schedules in bells.json
import { entriesOn, schoolYearOf, weekdayRotationCode, type Snapshot } from '@skylight/core';
import bells from './bells.json';

interface BellPeriod {
	period: string;
	start: string; // 24h hh:mm, district time
	end: string;
}

// periods split by lunch are left out on purpose, no window means the readout turns off for them
interface BellSchool {
	name: string;
	periods: BellPeriod[];
}

export interface BellNow {
	period: string;
	course: string;
	left: number; // whole minutes, rounded up so the last minute reads 1 not 0
	frac: number; // 0..1 through the period
	ends: string; // clock time the period ends, like 9:53 AM
	first: boolean;
	last: boolean;
}

const SCHOOLS = bells.schools as Record<string, BellSchool>;
const DISTRICT_TZ = 'America/Chicago';
const norm = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, ' ');
const mins = (hm: string): number => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));

// 24h hh:mm to 12h with am/pm, the end of a period is already in district time so no zone math
const fmtClock = (hm: string): string => {
	const h = Number(hm.slice(0, 2));
	return `${h % 12 || 12}:${hm.slice(3, 5)} ${h < 12 ? 'AM' : 'PM'}`;
};

// the school skyward lists for this school year, matched by a substring of its name (keys in bells.json); null until the first grades post or when it isn't in the file
function schoolOf(snap: Snapshot, today: string): BellSchool | null {
	const term = snap.academicHistory?.terms.find((t) => t.schoolYear === schoolYearOf(today));
	if (!term) return null;
	const sch = norm(term.school);
	return Object.entries(SCHOOLS).find(([k]) => sch.includes(k))?.[1] ?? null;
}

export const hasBells = (snap: Snapshot, today: string): boolean => schoolOf(snap, today) != null;

// null outside school hours, between periods, on weekends, or when nothing is scheduled for that period
export function bellNow(snap: Snapshot, today: string, at: Date): BellNow | null {
	const school = schoolOf(snap, today);
	const day = weekdayRotationCode(today);
	if (!school || !day || !snap.schedule) return null;
	const [h = '0', m = '0'] = new Intl.DateTimeFormat('en-GB', { timeZone: DISTRICT_TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
		.format(at)
		.split(':');
	const sec = at.getSeconds();
	const t = Number(h) * 60 + Number(m) + sec / 60;
	const i = school.periods.findIndex((p) => t >= mins(p.start) && t < mins(p.end));
	const p = school.periods[i];
	if (!p) return null;
	const entry = entriesOn(snap.schedule, day, today).find((e) => e.period === p.period);
	if (!entry) return null;
	const s = mins(p.start);
	const e = mins(p.end);
	return {
		period: p.period,
		course: entry.course,
		left: Math.max(1, Math.ceil(e - t)),
		frac: (t - s) / (e - s),
		ends: fmtClock(p.end),
		first: i === 0,
		last: i === school.periods.length - 1
	};
}
