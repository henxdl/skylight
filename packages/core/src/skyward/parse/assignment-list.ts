// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { SkywardError } from '../errors.js';
import { parseNumber } from './grade-bucket.js';

// the student assignment list browses (past/upcoming). the past one runs to hundreds of KB by spring
// and a full DOM parse ate too much of the worker's cpu budget, so this is a single linear scan
// over the td tags and their attributes instead

export interface ListAssignment {
	id: string; // data-id, same as SnapshotAssignment.id
	sectionId: string | null; // data-StudentSectionID, blank on some rows
	course: string; // course description, fallback match against grid name
	category: string;
	name: string;
	dueDate: string | null; // yyyy-mm-dd
	earned: number | null; // null when blank or non-numeric
	earnedRaw: string;
	possible: number | null;
	weight: number | null; // per-assignment multiplier, not the category weight
}

export type ListFilter = 'AllYear' | 'Current';

type Field =
	'due' | 'attach' | 'name' | 'course' | 'category' | 'earned' | 'possible' | 'weight' | 'attempts';

interface Cell {
	value: string;
	sid: string | null;
	// index just past the opening tag, the attachment anchor is read from here lazily
	at: number;
}

// header data-field-name -> field. matched by suffix since skyward prefixes some with the relation path
const FIELD_NAMES: ReadonlyArray<readonly [Field, string]> = [
	['due', 'DueDate'],
	['attach', 'AttachmentCount'],
	['name', 'Name'],
	['course', 'CourseOrTransferDescription'],
	['category', 'Category.Description'],
	['earned', 'PointsEarned'],
	['possible', 'MaxScoreDisplay'],
	['weight', 'WeightDisplay'],
	['attempts', 'AttemptCountDisplay']
];

// captured layout (oct 2026), only used when the header is missing. col 7 is a hidden grades column
const DEFAULT_COLS: ReadonlyArray<readonly [Field, number]> = [
	['due', 0],
	['attach', 1],
	['name', 2],
	['course', 3],
	['category', 6],
	['earned', 8],
	['possible', 9],
	['weight', 10],
	['attempts', 11]
];

const ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' '
};

const decode = (s: string): string =>
	s.indexOf('&') === -1
		? s
		: s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
				if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? m;
				const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
				return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
			});

// html attribute names are case-insensitive, skyward writes data-StudentSectionID camel-cased
const attrRe = (name: string): RegExp => new RegExp(`\\s${name}="([^"]*)"`, 'i');
const A_FIELD = attrRe('data-field-name');
const A_COL = attrRe('data-column-index');
const A_FIELD_IDX = attrRe('data-field-index');
const A_VALUE = attrRe('data-field-value');
const A_SID = attrRe('data-StudentSectionID');
const A_NAME = attrRe('data-name');
const A_SELECTED = attrRe('data-selected');
const A_POS = /\sid="[^"]*_row(\d+)_col(\d+)"/;

// quoted values are skipped whole, so a stray > inside one doesn't end the tag early
const TD = /<td\b((?:[^>"]|"[^"]*")*)>/g;

const attr = (tag: string, re: RegExp): string | null => re.exec(tag)?.[1] ?? null;

function fieldFor(name: string): Field | null {
	for (const [f, suffix] of FIELD_NAMES) {
		// a bare suffix match would let any other field ending in Name pose as the assignment name
		if (f === 'name' ? name === 'Name' || name.endsWith('.Name') : name.endsWith(suffix)) return f;
	}
	return null;
}

function isoDate(v: string): string | null {
	const iso = /^(\d{4}-\d{2}-\d{2})/.exec(v);
	if (iso) return iso[1]!;
	const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(v);
	return us ? `${us[3]}-${us[1]!.padStart(2, '0')}-${us[2]!.padStart(2, '0')}` : null;
}

export function parseAssignmentRows(html: string): ListAssignment[] {
	const header = new Map<Field, number>();
	// row -> col -> cell. the frozen-column body repeats the first columns, first copy wins
	const rows = new Map<number, Map<number, Cell>>();

	for (const m of html.matchAll(TD)) {
		const tag = m[1]!;
		const fname = attr(tag, A_FIELD);
		if (fname !== null) {
			const col = Number(attr(tag, A_COL) ?? attr(tag, A_FIELD_IDX) ?? NaN);
			const f = fieldFor(fname);
			if (f && Number.isInteger(col) && !header.has(f)) header.set(f, col);
			continue;
		}
		const pos = A_POS.exec(tag);
		if (!pos) continue;
		const r = Number(pos[1]);
		const c = Number(pos[2]);
		let row = rows.get(r);
		if (!row) rows.set(r, (row = new Map()));
		if (row.has(c)) continue;
		row.set(c, {
			value: decode(attr(tag, A_VALUE) ?? '').trim(),
			sid: attr(tag, A_SID) || null,
			at: m.index + m[0].length
		});
	}

	if (header.size === 0 && rows.size === 0) {
		throw new SkywardError('parse', 'Assignment list header not found.', {
			step: 'parse:assignment-list'
		});
	}
	const cols = header.size > 0 ? header : new Map(DEFAULT_COLS);

	const out: ListAssignment[] = [];
	for (const row of rows.values()) {
		const get = (f: Field): Cell | undefined => {
			const c = cols.get(f);
			return c === undefined ? undefined : row.get(c);
		};
		const val = (f: Field): string => get(f)?.value ?? '';

		const id = assignmentId(html, get('attach')) ?? firstId(html, row);
		if (!id) continue;
		let sid = get('attempts')?.sid ?? null;
		if (!sid) for (const c of row.values()) sid ??= c.sid;
		const earnedRaw = val('earned');
		out.push({
			id,
			sectionId: sid,
			course: val('course'),
			category: val('category'),
			name: val('name'),
			dueDate: isoDate(val('due')),
			earned: parseNumber(earnedRaw),
			earnedRaw,
			possible: parseNumber(val('possible')),
			weight: parseNumber(val('weight'))
		});
	}
	return out;
}

// the attachment anchor is the only place the assignment id shows up in a row
function assignmentId(html: string, cell: Cell | undefined): string | null {
	if (!cell) return null;
	const end = html.indexOf('</td', cell.at);
	const inner = html.slice(cell.at, end === -1 ? undefined : end);
	const m = /id="AttachmentDisplay-(\d+)"/.exec(inner) ?? /\sdata-id="(\d+)"/.exec(inner);
	return m ? m[1]! : null;
}

function firstId(html: string, row: Map<number, Cell>): string | null {
	for (const c of row.values()) {
		const id = assignmentId(html, c);
		if (id) return id;
	}
	return null;
}

// which date range the account last picked on the list screen; it's sticky per account and the
// sync leaves it alone, so callers need to know when they only got the current term
export function parseListFilter(screenHtml: string): ListFilter | null {
	for (const m of screenHtml.matchAll(/<sky-filteroptionselector\b((?:[^>"]|"[^"]*")*)>/gi)) {
		const tag = m[1]!;
		if (attr(tag, A_NAME) !== 'DateRangeModeAssignment') continue;
		const v = attr(tag, A_SELECTED);
		return v === 'AllYear' || v === 'Current' ? v : null;
	}
	return null;
}
