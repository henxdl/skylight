// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { SkywardError } from '../errors.js';
import { attr, parseHtml, queryAll, queryOne, text } from './dom.js';

// parsers for the three fragments behind one grade cell: panel header, assignments grid, weights

export function parseNumber(s: string): number | null {
	const t = s.replace(/[%,\s]/g, '');
	if (t === '') return null;
	const n = Number(t);
	return Number.isFinite(n) ? n : null;
}

export function parseUsDate(s: string): string | null {
	const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.trim());
	if (!m) return null;
	return `${m[3]}-${m[1]!.padStart(2, '0')}-${m[2]!.padStart(2, '0')}`;
}

export function parsePoints(s: string): { earned: number | null; possible: number | null } {
	const [a, b] = s.split('/');
	return { earned: parseNumber(a ?? ''), possible: parseNumber(b ?? '') };
}

// data-foo-bar -> fooBar, the way jQuery's .data() keys them
const camel = (k: string): string => k.replace(/^data-/, '').replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

export interface BucketHeader {
	course: string;
	teacher: string;
	scheduleLabel: string;
	term: string;
	termStart: string | null;
	termEnd: string | null;
	gradeRaw: string;
	percent: number | null;
	calculationForm: Record<string, string> | null;
}

export function parseBucketHeader(html: string): BucketHeader {
	const doc = parseHtml(html);
	const ref = queryOne(doc, '.SegmentedAssignmentsReferenceInformation.white');
	if (!ref) {
		throw new SkywardError('parse', 'Grade bucket header not found.', { step: 'parse:bucket-header' });
	}
	const cells = queryAll(ref, '.SegmentedAssignmentsInformationCell');
	const divs = (cell: (typeof cells)[number] | undefined) =>
		cell ? queryAll(cell, ':scope > div').map((d) => text(d)) : [];

	const [course = '', teacher = '', scheduleLabel = ''] = divs(cells[0]);
	const [term = '', range = ''] = divs(cells[1]);
	const [gradeRaw = '', pct = ''] = divs(cells[2]);
	const [start, end] = range.split('-').map((d) => parseUsDate(d) ?? null);

	const btn = queryOne(doc, 'a.referenceCalculationButton');
	let calculationForm: Record<string, string> | null = null;
	if (btn) {
		calculationForm = {};
		for (const [k, v] of Object.entries(btn.attribs)) if (k.startsWith('data-')) calculationForm[camel(k)] = v;
	}

	return {
		course,
		teacher,
		scheduleLabel,
		term,
		termStart: start ?? null,
		termEnd: end ?? null,
		gradeRaw,
		percent: parseNumber(pct),
		calculationForm
	};
}

const MISSING_SCORE = /^m(issing)?$/i;

export interface BucketAssignment {
	name: string;
	dueDate: string | null;
	percent: number | null;
	earned: number | null;
	possible: number | null;
	attempts: number | null;
	assignmentId: string | null;
	assignmentIdHash: string | null;
	// shared icon for missing/dropped/No Count, only tells you the details are worth opening
	flagged: boolean;
	detailsForm: Record<string, string> | null;
	// always false out of this parser, fetchGradeBucket fills it in after checking the popup
	noCount: boolean;
	// the score cell reads M, the popup's checkbox can add to it
	missing: boolean;
}

export interface BucketCategory {
	name: string;
	percent: number | null;
	earned: number | null;
	possible: number | null;
	assignments: BucketAssignment[];
}

export function parseBucketAssignments(html: string): BucketCategory[] {
	const doc = parseHtml(html);
	const rows = queryAll(doc, 'tr[id*="_unlockedRow"]');
	// aide/pass-fail periods render a header and no rows, not a parse failure
	if (rows.length === 0) return [];

	const categories: BucketCategory[] = [];
	for (const row of rows) {
		const tds = queryAll(row, ':scope > td').map((td) => text(td));
		// [button column, description, due date, score, points, attempts]
		const [, desc = '', due = '', score = '', points = '', attempts = ''] = tds;
		const p = parsePoints(points);

		if ((row.attribs.class ?? '').includes('segmentedBrowseParentRow')) {
			categories.push({
				name: desc,
				percent: parseNumber(score),
				earned: p.earned,
				possible: p.possible,
				assignments: []
			});
			continue;
		}

		const cur = categories[categories.length - 1];
		if (!cur) continue;
		const link = queryOne(row, 'a[data-assignment-id]');
		const first = queryAll(row, ':scope > td')[0];
		const flagged = !!first && !!queryOne(first, '.assignmentRowRendererExclamationIcon, use[href="#svg-Exclamation"]');
		let detailsForm: Record<string, string> | null = null;
		if (link) {
			detailsForm = {};
			for (const [k, v] of Object.entries(link.attribs)) if (k.startsWith('data-')) detailsForm[camel(k)] = v;
		}
		cur.assignments.push({
			name: desc,
			dueDate: parseUsDate(due),
			percent: parseNumber(score),
			earned: p.earned,
			possible: p.possible,
			attempts: parseNumber(attempts),
			assignmentId: attr(link, 'data-assignment-id') ?? null,
			assignmentIdHash: attr(link, 'data-assignment-id-hash') ?? null,
			flagged,
			detailsForm,
			noCount: false,
			missing: MISSING_SCORE.test(score.trim())
		});
	}
	return categories;
}

export interface AssignmentFlags {
	noCount: boolean;
	missing: boolean;
	dropped: boolean;
}

// checked box is the only reliable signal here, the grid's icon is shared by all three flags
export function parseAssignmentDetails(html: string): AssignmentFlags {
	const doc = parseHtml(html);
	const flags: AssignmentFlags = { noCount: false, missing: false, dropped: false };
	for (const field of queryAll(doc, '.fieldWrapper')) {
		// by class not type, skyward's markup runs two attributes together right before type
		const box = queryOne(field, 'input.checkbox');
		if (!box) continue;
		const label = text(queryOne(field, 'label, .decorativeLabel')).trim().toLowerCase();
		const on = box.attribs.checked !== undefined || box.attribs['data-original-value'] === 'true';
		if (label === 'no count') flags.noCount = on;
		else if (label === 'missing assignment') flags.missing = on;
		else if (label === 'is dropped') flags.dropped = on;
	}
	return flags;
}

export interface CategoryWeight {
	category: string;
	weightPercent: number | null;
	adjustedWeight: number | null;
	percentEarned: number | null;
}

const WEIGHT_COLUMNS: Record<string, keyof CategoryWeight> = {
	'Category Description': 'category',
	'Weight Percent': 'weightPercent',
	'Adjusted Weight': 'adjustedWeight',
	'Percent Earned': 'percentEarned'
};

export function parseCategoryWeights(html: string): CategoryWeight[] {
	const doc = parseHtml(html);
	const headers = queryAll(doc, '[id*="HeaderColumnText_"]:not([id*="_locked"])').map((e) => text(e));
	if (!headers.includes('Category Description')) {
		throw new SkywardError('parse', 'Category weights table not found.', { step: 'parse:weights' });
	}
	const out: CategoryWeight[] = [];
	for (const row of queryAll(doc, 'tr[id*="_unlockedRow"]')) {
		const tds = queryAll(row, ':scope > td').map((td) => text(td));
		const rec: CategoryWeight = { category: '', weightPercent: null, adjustedWeight: null, percentEarned: null };
		headers.forEach((h, i) => {
			const key = WEIGHT_COLUMNS[h];
			if (!key) return;
			if (key === 'category') rec.category = tds[i] ?? '';
			else rec[key] = parseNumber(tds[i] ?? '');
		});
		if (rec.category) out.push(rec);
	}
	return out;
}
