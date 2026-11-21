// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// the assignment list as the change signal: decides per nine-weeks whether the cached copy holds, the list
// alone explains the grid, or skyward's bucket has to be opened
import { computeTermGrade, round, type CategoryWeightInput } from '../grades/calc.js';
import type { ListAssignment } from '../skyward/parse/assignment-list.js';
import type { SnapshotAssignment, SnapshotCourse, SnapshotPeriod } from './types.js';

export interface TermDates {
	start: string | null;
	end: string | null;
}

export type PeriodPlan =
	// cached or list-updated copy, no bucket request
	{ kind: 'keep'; period: SnapshotPeriod } | { kind: 'bucket' };

export interface PlanInput {
	known: SnapshotPeriod | undefined;
	// grid cell right now
	raw: string;
	// previous snapshot's grid cell, only trusted for copies saved before readRaw existed when there's no list
	rawBefore: string | undefined;
	// list rows placed in this period, null when the list wasn't read this run
	rows: readonly ListAssignment[] | null;
	// grid-only reuse window (a day since readAt) still open for this copy
	fresh: boolean;
	rev: number;
	at: string;
}

const norm = (s: string): string => s.trim().replace(/\s+/g, ' ').toLowerCase();
const scored = (r: ListAssignment): boolean => r.earned != null && r.possible != null;
// a per-assignment multiplier other than 1 may scale the points differently in the bucket, so those
// rows never overwrite bucket values or count as explained
const plain = (r: ListAssignment): boolean => r.weight == null || r.weight === 1;

// FNV-1a over the fields that move a grade or a placement; only ever compared for equality
export function rowsHash(rows: readonly ListAssignment[]): string {
	const s = [...rows]
		.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
		.map((r) => `${r.id}|${r.earnedRaw}|${r.possible ?? ''}|${r.dueDate ?? ''}|${r.category}`)
		.join('\n');
	let h = 0x811c9dc5;
	for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
	return `${(h >>> 0).toString(36)}.${rows.length}`;
}

// grid shows '96' or '91.5', so the computed grade only has to agree at that many decimals
export function matchesCell(percent: number | null, raw: string): boolean {
	const t = raw.trim();
	if (percent == null || !/^\d+(\.\d+)?$/.test(t)) return false;
	return round(percent, t.split('.')[1]?.length ?? 0) === Number(t);
}

// section id first; some rows leave it blank, and those match on the course name instead
export function groupRows(
	rows: readonly ListAssignment[],
	courses: ReadonlyArray<{ id: string; name: string }>
): Map<string, ListAssignment[]> {
	const ids = new Set(courses.map((c) => c.id));
	const byName = new Map(courses.map((c) => [norm(c.name), c.id]));
	const out = new Map<string, ListAssignment[]>(courses.map((c) => [c.id, []]));
	for (const r of rows) {
		const id = r.sectionId && ids.has(r.sectionId) ? r.sectionId : byName.get(norm(r.course));
		if (id) out.get(id)!.push(r);
	}
	return out;
}

// every course shares the district's nine-weeks dates, so any course's read period tells them
export function termDates(
	courses: Iterable<Pick<SnapshotCourse, 'periods'>>
): Map<string, TermDates> {
	const out = new Map<string, TermDates>();
	for (const c of courses)
		for (const [nw, p] of Object.entries(c.periods))
			if (p.termEnd && !out.get(nw)?.end) out.set(nw, { start: p.termStart, end: p.termEnd });
	return out;
}

// due date -> nine-weeks; past the last known term end it goes to the next one whose dates nobody has read yet
function nwFor(
	due: string,
	nws: readonly string[],
	terms: ReadonlyMap<string, TermDates>
): string | null {
	let prevEnd: string | null = null;
	for (const nw of nws) {
		const end = terms.get(nw)?.end;
		if (end) {
			if (due <= end) return nw;
			prevEnd = end;
			continue;
		}
		return prevEnd && due > prevEnd ? nw : null;
	}
	return null;
}

// a row already read from a bucket stays where skyward put it, everything else goes by due date
export function placeRows(
	rows: readonly ListAssignment[],
	periods: Readonly<Record<string, SnapshotPeriod>>,
	nws: readonly string[],
	terms: ReadonlyMap<string, TermDates>
): Map<string, ListAssignment[]> {
	const home = new Map<string, string>();
	for (const [nw, p] of Object.entries(periods)) for (const a of p.assignments) home.set(a.id, nw);
	const out = new Map<string, ListAssignment[]>();
	for (const r of rows) {
		const nw = home.get(r.id) ?? (r.dueDate ? nwFor(r.dueDate, nws, terms) : null);
		if (!nw) continue;
		const list = out.get(nw);
		if (list) list.push(r);
		else out.set(nw, [r]);
	}
	return out;
}

const fromRow = (r: ListAssignment): SnapshotAssignment => ({
	id: r.id,
	name: r.name,
	category: r.category,
	dueDate: r.dueDate,
	earned: r.earned,
	possible: r.possible,
	...(/^m(issing)?$/i.test(r.earnedRaw.trim()) ? { missing: true } : {})
});

// list values onto the cached items; only items that came from the list can be taken away by it
export function applyRows(
	known: readonly SnapshotAssignment[],
	rows: readonly ListAssignment[],
	listIds: readonly string[]
): { assignments: SnapshotAssignment[]; listIds: string[] } {
	const byId = new Map(rows.map((r) => [r.id, r]));
	const fromList = new Set(listIds);
	const knownIds = new Set(known.map((a) => a.id));
	const used = new Set<string>();
	// unlinked bucket rows carry a category:name:due id, the list knows them by their real one
	const loose = rows.filter((r) => !knownIds.has(r.id));
	const sameRow = (a: SnapshotAssignment) =>
		loose.find(
			(r) =>
				!used.has(r.id) &&
				norm(r.category) === norm(a.category) &&
				norm(r.name) === norm(a.name) &&
				r.dueDate === a.dueDate
		);

	const out: SnapshotAssignment[] = [];
	const ids: string[] = [];
	for (const a of known) {
		const r = byId.get(a.id) ?? sameRow(a);
		if (!r) {
			if (fromList.has(a.id)) continue;
			out.push(a);
			continue;
		}
		used.add(r.id);
		if (fromList.has(a.id)) ids.push(a.id);
		// '*', 'M' and the like read as no score in the list, the bucket's value is the better one
		const keepScore =
			!plain(r) || (r.earned == null && r.earnedRaw.trim() !== '' && a.earned != null);
		out.push({
			...a,
			name: r.name,
			dueDate: r.dueDate,
			...(keepScore ? {} : { earned: r.earned, possible: r.possible })
		});
	}
	for (const r of rows) {
		if (used.has(r.id) || knownIds.has(r.id)) continue;
		used.add(r.id);
		out.push(fromRow(r));
		ids.push(r.id);
	}
	return { assignments: out, listIds: ids };
}

const withListIds = (p: SnapshotPeriod, ids: readonly string[]): SnapshotPeriod => {
	const { listIds: _, ...rest } = p;
	return ids.length ? { ...rest, listIds: [...ids] } : rest;
};

export function planPeriod(input: PlanInput): PeriodPlan {
	const { known, raw, rows, at } = input;
	if (!known || known.listOnly || known.parseRev !== input.rev) return { kind: 'bucket' };

	if (!rows) {
		// copies saved before readRaw only have the previous grid to go on
		const readRaw = known.readRaw ?? input.rawBefore;
		if (!input.fresh || readRaw !== raw) return { kind: 'bucket' };
		return { kind: 'keep', period: known.readRaw ? known : { ...known, readRaw: raw } };
	}

	const listHash = rowsHash(rows);
	if (listHash === known.listHash && known.readRaw === raw)
		return { kind: 'keep', period: { ...known, readAt: at } };
	if (!known.weights) return { kind: 'bucket' };

	const covered = new Set(known.weights.map((w) => norm(w.category)));
	if (rows.some((r) => scored(r) && !covered.has(norm(r.category)))) return { kind: 'bucket' };
	const knownIds = new Set(known.assignments.map((a) => a.id));
	if (rows.some((r) => scored(r) && !plain(r) && !knownIds.has(r.id))) return { kind: 'bucket' };

	const merged = applyRows(known.assignments, rows, known.listIds ?? []);
	const percent = computeTermGrade(merged.assignments, known.weights).percent;
	if (!matchesCell(percent, raw)) return { kind: 'bucket' };
	return {
		kind: 'keep',
		period: withListIds(
			{
				...known,
				assignments: merged.assignments,
				skywardPercent: round(percent!),
				readRaw: raw,
				readAt: at,
				listHash
			},
			merged.listIds
		)
	};
}

// a nine-weeks whose grid cell is still blank (nothing graded yet has no bucket link), built from the list
export function fillPeriod(
	nw: string,
	rows: readonly ListAssignment[],
	known: SnapshotPeriod | undefined,
	weights: CategoryWeightInput[] | null,
	term: TermDates | undefined,
	at: string
): SnapshotPeriod {
	const merged = applyRows(known?.assignments ?? [], rows, known?.listIds ?? []);
	return withListIds(
		{
			period: nw,
			term: known?.term ?? nw,
			termStart: known?.termStart ?? term?.start ?? null,
			termEnd: known?.termEnd ?? term?.end ?? null,
			skywardPercent: null,
			assignments: merged.assignments,
			weights: known?.weights ?? weights,
			readRaw: '',
			readAt: at,
			listHash: rowsHash(rows),
			listOnly: true
		},
		merged.listIds
	);
}
