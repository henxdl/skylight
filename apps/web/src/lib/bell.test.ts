import { describe, expect, it } from 'vitest';
import type { Snapshot } from '@skylight/core';
import { bellNow, passingNow, shortLeft } from './bell';

const course = (period: number, name: string) => ({
	id: `c${period}`,
	name,
	schedule: `Period ${period} - Year`,
	periods: {},
	grid: { NW1: { percent: 95 } }
});

// plano west senior, 2026-10-28 is a wednesday; cdt is utc-5
const snap = (periods: number[]) =>
	({
		gradeLevel: 12,
		courses: periods.map((p) => course(p, `Class ${p}`)),
		academicHistory: { terms: [{ schoolYear: '2026-2027', school: 'Plano West Senior High - 010' }] }
	}) as unknown as Snapshot;

const at = (hm: string) => new Date(`2026-10-28T${hm}:00-05:00`);

describe('passingNow', () => {
	it('is the gap between two of their classes', () => {
		expect(passingNow(snap([1, 2, 3]), at('09:55'))).toMatchObject({ period: '2', next: 'Class 2', left: 4, starts: '9:59 AM' });
		expect(passingNow(snap([1, 2, 3]), at('09:55'))!.frac).toBeCloseTo(3 / 7);
	});

	it('is off during class, and bellNow is on', () => {
		expect(passingNow(snap([1, 2]), at('09:30'))).toBeNull();
		expect(bellNow(snap([1, 2]), at('09:30'))).toMatchObject({ period: '1' });
	});

	it('does not call lunch or a free period passing', () => {
		expect(passingNow(snap([3, 5]), at('12:30'))).toBeNull();
		expect(passingNow(snap([1, 3]), at('09:55'))).toBeNull();
	});

	it('takes the 15 minute gap after zero period', () => {
		expect(passingNow(snap([0, 1]), at('09:00'))).toMatchObject({ period: '1', left: 5 });
	});

	it('is off before the first class and after the last', () => {
		expect(passingNow(snap([1, 2]), at('08:59'))).toBeNull();
		expect(passingNow(snap([1, 2]), at('10:55'))).toBeNull();
	});

	it('is off on a weekend', () => {
		expect(passingNow(snap([1, 2]), new Date('2026-10-31T09:55:00-05:00'))).toBeNull();
	});
});

describe('rice middle', () => {
	const rice = (gradeLevel: number, school: string, year = '2026-2027') =>
		({
			gradeLevel,
			courses: [1, 2, 6].map((p) => course(p, `Class ${p}`)),
			academicHistory: { terms: [{ schoolYear: year, school }] }
		}) as unknown as Snapshot;
	it('reads its own bells for a student there', () => {
		expect(bellNow(rice(7, 'Rice Middle School - 041'), at('08:30'))).toMatchObject({ period: '1', ends: '9:16 AM' });
		expect(passingNow(rice(7, 'Rice Middle School - 041'), at('09:17'))).toMatchObject({ period: '2', starts: '9:20 AM' });
	});
	it('keeps a 7th grader on it before this year posts, but not a 6th grader or another campus', () => {
		expect(bellNow(rice(7, 'Rice Middle School', '2025-2026'), at('08:30'))).toMatchObject({ period: '1' });
		expect(bellNow(rice(6, 'Haggard Elementary', '2025-2026'), at('08:30'))).toBeNull();
		expect(bellNow(rice(7, 'Wilson Middle School'), at('08:30'))).toBeNull();
	});
});

describe('schools not listed', () => {
	it('get no readout, even at a high school with similar bells', () => {
		const s = { gradeLevel: 10, courses: [course(1, 'x')], academicHistory: { terms: [{ schoolYear: '2026-2027', school: 'Somewhere High' }] } } as unknown as Snapshot;
		expect(bellNow(s, at('09:30'))).toBeNull();
		expect(bellNow({ ...s, academicHistory: null } as Snapshot, at('09:30'))).toBeNull();
	});
});

describe('shortLeft', () => {
	it('counts minutes, rounded up, then seconds in the last minute', () => {
		expect(shortLeft(754)).toEqual({ n: 13, unit: 'min' });
		expect(shortLeft(60)).toEqual({ n: 1, unit: 'min' });
		expect(shortLeft(59)).toEqual({ n: 59, unit: 'sec' });
	});
});
