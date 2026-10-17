// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { computeTermGrade } from '../grades/calc.js';
import type { ListAssignment } from '../skyward/parse/assignment-list.js';
import {
	applyRows,
	fillPeriod,
	groupRows,
	matchesCell,
	placeRows,
	planPeriod,
	rowsHash,
	termDates,
	type PlanInput
} from './list-merge.js';
import type { SnapshotAssignment, SnapshotPeriod } from './types.js';

const REV = 3;
const AT0 = '2026-10-28T12:00:00.000Z';
const AT1 = '2026-10-29T12:00:00.000Z';
const WEIGHTS = [
	{ category: 'Major Grades', weight: 60 },
	{ category: 'Minor Grades', weight: 40 }
];
const NWS = ['NW1', 'NW2', 'NW3', 'NW4'];

const r = (
	id: string,
	category: string,
	earned: number | null,
	due = '2026-09-20',
	extra: Partial<ListAssignment> = {}
): ListAssignment => ({
	id,
	sectionId: 'S1',
	course: 'ALGEBRA II H',
	category,
	name: `Item ${id}`,
	dueDate: due,
	earned,
	earnedRaw: earned == null ? '' : earned.toFixed(2),
	possible: 100,
	weight: 1,
	...extra
});

const a = (
	id: string,
	category: string,
	earned: number | null,
	due = '2026-09-20'
): SnapshotAssignment => ({
	id,
	name: `Item ${id}`,
	category,
	dueDate: due,
	earned,
	possible: earned == null ? null : 100
});

// 60% major at 90, 40% minor at 90 -> 90
const BASE = [a('1', 'Major Grades', 90), a('2', 'Minor Grades', 90)];
const BASE_ROWS = [r('1', 'Major Grades', 90), r('2', 'Minor Grades', 90)];

const period = (extra: Partial<SnapshotPeriod> = {}): SnapshotPeriod => ({
	period: 'NW1',
	term: 'NW1',
	termStart: '2026-08-11',
	termEnd: '2026-10-09',
	skywardPercent: 90,
	assignments: BASE,
	weights: WEIGHTS,
	parseRev: REV,
	readRaw: '90',
	readAt: AT0,
	...extra
});

const plan = (input: Partial<PlanInput>) =>
	planPeriod({
		known: period(),
		raw: '90',
		rawBefore: '90',
		rows: null,
		fresh: true,
		rev: REV,
		at: AT1,
		...input
	});

describe('planPeriod without the list (grid-only, like before)', () => {
	it('keeps a recent copy whose cell has not moved since it was read', () => {
		expect(plan({}).kind).toBe('keep');
	});

	it('opens the bucket when the cell moved, the copy is a day old, or there is none', () => {
		expect(plan({ raw: '91' }).kind).toBe('bucket');
		expect(plan({ fresh: false }).kind).toBe('bucket');
		expect(plan({ known: undefined }).kind).toBe('bucket');
	});

	it('re-reads a copy from an older parser or one saved before parse revisions existed', () => {
		expect(plan({ known: period({ parseRev: REV - 1 }) }).kind).toBe('bucket');
		const { parseRev: _, ...old } = period();
		expect(plan({ known: old }).kind).toBe('bucket');
	});

	it('refetches a stale copy kept past the budget, even though the snapshot already stored the new cell', () => {
		// real case: biology read at 85, cell went to 87 in a run that ran out of budget
		expect(plan({ known: period({ readRaw: '85' }), raw: '87', rawBefore: '87' }).kind).toBe(
			'bucket'
		);
	});

	it('falls back to the previous grid for a copy saved before readRaw, and stamps it', () => {
		const { readRaw: _, ...old } = period();
		const p = plan({ known: old, raw: '90', rawBefore: '90' });
		expect(p.kind === 'keep' && p.period.readRaw).toBe('90');
		expect(plan({ known: old, raw: '91', rawBefore: '90' }).kind).toBe('bucket');
	});
});

describe('planPeriod with the list', () => {
	const known = period({ listHash: rowsHash(BASE_ROWS) });

	it('keeps an unchanged period without a request and marks it checked', () => {
		const p = plan({ known, rows: BASE_ROWS, fresh: false });
		expect(p).toEqual({ kind: 'keep', period: { ...known, readAt: AT1 } });
	});

	it('picks up an ungraded new assignment that leaves the grade where it was', () => {
		const p = plan({ known, rows: [...BASE_ROWS, r('3', 'Minor Grades', null, '2026-10-06')] });
		expect(p.kind).toBe('keep');
		if (p.kind !== 'keep') return;
		expect(p.period.assignments.map((x) => x.id)).toEqual(['1', '2', '3']);
		expect(p.period.listIds).toEqual(['3']);
		expect(p.period.listHash).not.toBe(known.listHash);
	});

	it('accepts a score change the grid agrees with (major 90 -> 100 moves 90 to 96)', () => {
		const p = plan({
			known,
			raw: '96',
			rows: [r('1', 'Major Grades', 100), r('2', 'Minor Grades', 90)]
		});
		expect(p.kind).toBe('keep');
		if (p.kind !== 'keep') return;
		expect(p.period.assignments[0]!.earned).toBe(100);
		expect(p.period.readRaw).toBe('96');
		expect(p.period.skywardPercent).toBe(96);
	});

	it("opens the bucket when the list can't explain the grid", () => {
		// a No Count or a dropped score the list doesn't show
		expect(
			plan({ known, raw: '93', rows: [r('1', 'Major Grades', 100), r('2', 'Minor Grades', 90)] })
				.kind
		).toBe('bucket');
	});

	it('opens the bucket for a scored row in a category the weights miss', () => {
		expect(plan({ known, rows: [...BASE_ROWS, r('3', 'Projects', 90)] }).kind).toBe('bucket');
	});

	it('opens the bucket for a new scored row with a multiplier the bucket may scale', () => {
		expect(
			plan({
				known,
				rows: [...BASE_ROWS, r('3', 'Minor Grades', 90, '2026-09-21', { weight: 0.5 })]
			}).kind
		).toBe('bucket');
	});

	it('opens the bucket when a changed period has no weights to check against', () => {
		expect(
			plan({ known: period({ weights: null }), rows: [...BASE_ROWS, r('3', 'Minor Grades', null)] })
				.kind
		).toBe('bucket');
	});

	it('verifies a copy saved before readRaw through the list instead of refetching it', () => {
		const { readRaw: _, ...old } = period();
		const p = plan({ known: old, rows: BASE_ROWS, rawBefore: '90' });
		expect(p.kind === 'keep' && p.period.readRaw).toBe('90');
	});

	it('opens the bucket once a list-built nine-weeks gets a grid cell', () => {
		expect(plan({ known: period({ listOnly: true }), rows: BASE_ROWS }).kind).toBe('bucket');
	});
});

describe('matchesCell', () => {
	it('compares at the precision the grid shows', () => {
		expect(matchesCell(95.6, '96')).toBe(true);
		expect(matchesCell(91.46, '91.5')).toBe(true);
		expect(matchesCell(91.44, '91.5')).toBe(false);
		expect(matchesCell(90.5, '90')).toBe(false);
	});

	it('never matches a letter cell or a missing grade', () => {
		expect(matchesCell(90, 'P')).toBe(false);
		expect(matchesCell(null, '90')).toBe(false);
	});
});

describe('applyRows', () => {
	it('drops a list-sourced item the list no longer has, never a bucket one', () => {
		const known = [...BASE, a('3', 'Minor Grades', null)];
		const res = applyRows(known, [r('1', 'Major Grades', 90)], ['3']);
		expect(res.assignments.map((x) => x.id)).toEqual(['1', '2']);
		expect(res.listIds).toEqual([]);
	});

	it('matches an unlinked bucket row to its list row by category, name and date', () => {
		const known = [
			{ ...a('Minor Grades:Item 9:2026-09-20', 'Minor Grades', null), name: 'Item 9' }
		];
		const res = applyRows(known, [r('9', 'Minor Grades', 80)], []);
		expect(res.assignments).toEqual([{ ...known[0]!, earned: 80, possible: 100 }]);
	});

	it("keeps the bucket's score when the list shows a mark instead of a number", () => {
		const res = applyRows(
			BASE,
			[r('1', 'Major Grades', null, '2026-09-20', { earnedRaw: '*' }), BASE_ROWS[1]!],
			[]
		);
		expect(res.assignments[0]!.earned).toBe(90);
	});

	it('keeps the No Count flag the bucket found', () => {
		const res = applyRows([{ ...BASE[0]!, noCount: true }], [r('1', 'Major Grades', 50)], []);
		expect(res.assignments[0]).toMatchObject({ earned: 50, noCount: true });
	});
});

describe('placeRows', () => {
	const terms = termDates([{ periods: { NW1: period() } }]);

	it('leaves a row where a bucket already put it, whatever its date', () => {
		const placed = placeRows(
			[r('1', 'Major Grades', 90, '2026-10-20')],
			{ NW1: period() },
			NWS,
			terms
		);
		expect([...placed.keys()]).toEqual(['NW1']);
	});

	it('places new rows by due date, after the last known end into the next nine-weeks', () => {
		const placed = placeRows(
			[r('5', 'Minor Grades', null, '2026-09-01'), r('6', 'Minor Grades', null, '2026-10-19')],
			{},
			NWS,
			terms
		);
		expect(placed.get('NW1')!.map((x) => x.id)).toEqual(['5']);
		expect(placed.get('NW2')!.map((x) => x.id)).toEqual(['6']);
	});

	it('skips rows without a date, and can not place anything before any dates are known', () => {
		expect(
			placeRows([r('5', 'Minor Grades', null, '2026-09-01', { dueDate: null })], {}, NWS, terms)
				.size
		).toBe(0);
		expect(placeRows([r('5', 'Minor Grades', null)], {}, NWS, new Map()).size).toBe(0);
	});
});

describe('groupRows', () => {
	it('matches by section id, and by course name when the row leaves it blank', () => {
		const g = groupRows(
			[
				r('1', 'Major Grades', 90),
				r('2', 'Major Grades', 90, '2026-09-20', {
					sectionId: null,
					course: 'Environmental  Sci AP '
				})
			],
			[
				{ id: 'S1', name: 'ALGEBRA II H' },
				{ id: 'S2', name: 'ENVIRONMENTAL SCI AP' }
			]
		);
		expect(g.get('S1')!.map((x) => x.id)).toEqual(['1']);
		expect(g.get('S2')!.map((x) => x.id)).toEqual(['2']);
	});
});

describe('rowsHash', () => {
	it('ignores row order but not a changed score', () => {
		expect(rowsHash([...BASE_ROWS].reverse())).toBe(rowsHash(BASE_ROWS));
		expect(rowsHash([r('1', 'Major Grades', 91), BASE_ROWS[1]!])).not.toBe(rowsHash(BASE_ROWS));
	});
});

describe('fillPeriod', () => {
	it('builds a blank nine-weeks from the list with borrowed weights and no grade (real AP environmental science case)', () => {
		const rows = ['1', '2', '3', '4', '5', '6'].map((id) =>
			r(`7${id}`, Number(id) % 2 ? 'Major Grades' : 'Minor Grades', null, '2026-10-2' + id)
		);
		const p = fillPeriod(
			'NW2',
			rows,
			undefined,
			WEIGHTS,
			{ start: '2026-10-13', end: '2026-12-19' },
			AT1
		);
		expect(p).toMatchObject({
			period: 'NW2',
			skywardPercent: null,
			termStart: '2026-10-13',
			weights: WEIGHTS,
			readRaw: '',
			listOnly: true
		});
		expect(p.assignments).toHaveLength(6);
		expect(p.listIds).toHaveLength(6);
		expect(computeTermGrade(p.assignments, p.weights).percent).toBeNull();
	});
});
