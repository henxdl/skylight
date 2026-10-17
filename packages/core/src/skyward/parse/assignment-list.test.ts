// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { parseAssignmentRows, parseListFilter } from './assignment-list.js';
import {
	LIST_COLUMNS,
	LIST_KEYS,
	PAST_ROWS,
	listBrowse,
	listScreen,
	type FakeRow
} from '../testing/assignment-list-fixtures.js';

const PAST = listBrowse(LIST_KEYS.past, PAST_ROWS);

describe('parseAssignmentRows', () => {
	it('reads every row once even though the frozen columns repeat them', () => {
		const items = parseAssignmentRows(PAST);
		expect(items.map((it) => it.id)).toEqual(['1001', '1002', '1003', '1004', '1005']);
		expect(items[1]).toEqual({
			id: '1002',
			sectionId: '9001',
			course: 'BIOLOGY H',
			category: 'Major Grades',
			name: 'Unit 3 Test',
			dueDate: '2026-10-23',
			earned: 92,
			earnedRaw: '92.00',
			possible: 100,
			weight: 1
		});
	});

	it('leaves a blank score and a blank section id as null', () => {
		expect(parseAssignmentRows(PAST)[0]).toMatchObject({
			earned: null,
			earnedRaw: '',
			sectionId: null
		});
	});

	it('keeps the raw text of a non-numeric score but no number', () => {
		const items = parseAssignmentRows(PAST);
		expect(items[3]).toMatchObject({ earned: null, earnedRaw: 'M' });
		expect(items[4]).toMatchObject({ earned: null, earnedRaw: '*', possible: 10, weight: 0.5 });
	});

	it('decodes entities in names', () => {
		const items = parseAssignmentRows(PAST);
		expect(items[2]!.name).toBe('Pride & Prejudice Essay');
		expect(items[3]!.name).toBe('Vocab Quiz "B"');
	});

	it('maps columns by the header, so a reordered grid still lines up', () => {
		// swap score and category positions, and move the attachment column last
		const moved = LIST_COLUMNS.map(([f, l, c]): readonly [string, string, number] =>
			c === 8 ? [f, l, 6] : c === 6 ? [f, l, 8] : c === 1 ? [f, l, 12] : [f, l, c]
		);
		const items = parseAssignmentRows(listBrowse(LIST_KEYS.past, PAST_ROWS, moved));
		expect(items[1]).toMatchObject({ id: '1002', category: 'Major Grades', earned: 92 });
		expect(items[3]).toMatchObject({ id: '1004', category: 'Minor Grades', earnedRaw: 'M' });
	});

	it('falls back to the captured layout when there is no header', () => {
		const noHeader = PAST.replace(/<div id="[^"]*_header"[\s\S]*?<div id="[^"]*_body"/, '<div');
		expect(noHeader).not.toContain('data-field-name');
		expect(parseAssignmentRows(noHeader)[1]).toMatchObject({
			id: '1002',
			name: 'Unit 3 Test',
			earned: 92
		});
	});

	it('returns nothing for an empty grid that still has its header', () => {
		expect(parseAssignmentRows(listBrowse(LIST_KEYS.missing, []))).toEqual([]);
	});

	it('throws a parse error on something that is not a grid', () => {
		expect(() => parseAssignmentRows('<html>signed out</html>')).toThrow(/header not found/);
	});

	it('parses a long year-end list in order', () => {
		const rows: FakeRow[] = [];
		for (let i = 0; i < 400; i++) {
			rows.push({
				id: String(5000 + i),
				due: `2027-0${1 + (i % 5)}-${String(1 + (i % 28)).padStart(2, '0')}`,
				name: `Task ${i} & co`,
				course: `COURSE ${i % 8}`,
				category: i % 3 ? 'Minor Grades' : 'Major Grades',
				earned: i % 7 ? `${60 + (i % 41)}.00` : '',
				sid: String(9000 + (i % 8))
			});
		}
		const items = parseAssignmentRows(listBrowse(LIST_KEYS.past, rows));
		expect(items).toHaveLength(400);
		expect(items[399]).toMatchObject({
			id: '5399',
			name: 'Task 399 & co',
			course: 'COURSE 7',
			earned: null,
			sectionId: '9007',
			dueDate: '2027-05-08'
		});
		expect(items.filter((it) => it.earned === null)).toHaveLength(Math.ceil(400 / 7));
	});
});

describe('parseListFilter', () => {
	it('reads all year', () => {
		expect(parseListFilter(listScreen('AllYear'))).toBe('AllYear');
	});

	it('reads current term', () => {
		expect(parseListFilter(listScreen('Current'))).toBe('Current');
	});

	it('gives null when the date range selector is missing, not the sort one', () => {
		expect(parseListFilter(listScreen(null))).toBeNull();
	});
});
