// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// saved what-ifs, rebuilt field by field so nothing extra rides along

export type StoredEdit = { earned?: number | null; possible?: number | null };

export interface StoredAssignment {
	id: string;
	name: string;
	category: string;
	dueDate: string | null;
	earned: number | null;
	possible: number | null;
}

export interface StoredWhatIf {
	edits: Record<string, StoredEdit>;
	deleted: string[];
	added: StoredAssignment[];
}

export interface StoredExtra {
	id: string;
	label: string;
	level: 'regular' | 'honors' | 'ap';
}

export interface WhatIfState {
	whatIf: Record<string, Record<string, StoredWhatIf>>;
	overall: Record<string, Record<string, number>>;
	extra: StoredExtra[];
	order: string[];
}

export const MAX_WI_COURSES = 40;
export const MAX_WI_PERIODS = 12;
export const MAX_WI_ITEMS = 300;
const MAX_STR = 200;
const MAX_NUM = 1_000_000;
const LEVELS: ReadonlySet<string> = new Set(['regular', 'honors', 'ap']);

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' ? v.slice(0, MAX_STR) : null);
const key = (k: string): boolean => k.length > 0 && k.length <= MAX_STR && k !== '__proto__';
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-MAX_NUM, Math.min(MAX_NUM, v)) : null);
const entries = (v: unknown, max: number): [string, unknown][] => (isRec(v) ? Object.entries(v).filter(([k]) => key(k)).slice(0, max) : []);
const list = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);

function readEdit(v: unknown): StoredEdit | null {
	if (!isRec(v)) return null;
	const out: StoredEdit = {};
	for (const f of ['earned', 'possible'] as const) {
		if (!(f in v)) continue;
		const n = num(v[f]);
		if (n !== null || v[f] === null) out[f] = n;
	}
	return Object.keys(out).length ? out : null;
}

function readAssignment(v: unknown): StoredAssignment | null {
	if (!isRec(v)) return null;
	const id = str(v.id);
	if (!id) return null;
	return {
		id,
		name: str(v.name) ?? '',
		category: str(v.category) ?? '',
		dueDate: str(v.dueDate),
		earned: num(v.earned),
		possible: num(v.possible)
	};
}

function readWhatIf(v: unknown): StoredWhatIf | null {
	if (!isRec(v)) return null;
	const edits: Record<string, StoredEdit> = {};
	for (const [id, e] of entries(v.edits, MAX_WI_ITEMS)) {
		const r = readEdit(e);
		if (r) edits[id] = r;
	}
	const deleted = list(v.deleted, MAX_WI_ITEMS).filter((d): d is string => typeof d === 'string' && key(d));
	const added = list(v.added, MAX_WI_ITEMS).map(readAssignment).filter((a): a is StoredAssignment => a !== null);
	return Object.keys(edits).length || deleted.length || added.length ? { edits, deleted, added } : null;
}

export const emptyWhatIfState = (): WhatIfState => ({ whatIf: {}, overall: {}, extra: [], order: [] });

export const hasWhatIfState = (s: WhatIfState): boolean =>
	Object.keys(s.whatIf).length > 0 || Object.keys(s.overall).length > 0 || s.extra.length > 0;

// courses: ids still in the snapshot, others are dropped; null keeps all
export function readWhatIfState(v: unknown, courses: ReadonlySet<string> | null = null): WhatIfState {
	const out = emptyWhatIfState();
	if (!isRec(v)) return out;
	const extra = new Set<string>();
	for (const x of list(v.extra, MAX_WI_COURSES)) {
		if (!isRec(x)) continue;
		const id = str(x.id);
		if (!id || !key(id) || extra.has(id)) continue;
		extra.add(id);
		out.extra.push({ id, label: str(x.label) ?? '', level: typeof x.level === 'string' && LEVELS.has(x.level) ? (x.level as StoredExtra['level']) : 'regular' });
	}
	const known = (id: string): boolean => extra.has(id) || !courses || courses.has(id);
	for (const [cid, periods] of entries(v.whatIf, MAX_WI_COURSES)) {
		if (!known(cid)) continue;
		const per: Record<string, StoredWhatIf> = {};
		for (const [p, w] of entries(periods, MAX_WI_PERIODS)) {
			const r = readWhatIf(w);
			if (r) per[p] = r;
		}
		if (Object.keys(per).length) out.whatIf[cid] = per;
	}
	for (const [cid, periods] of entries(v.overall, MAX_WI_COURSES)) {
		if (!known(cid)) continue;
		const per: Record<string, number> = {};
		for (const [p, n] of entries(periods, MAX_WI_PERIODS)) {
			const r = num(n);
			if (r !== null) per[p] = r;
		}
		if (Object.keys(per).length) out.overall[cid] = per;
	}
	out.order = list(v.order, MAX_WI_COURSES * 2).filter((id): id is string => typeof id === 'string' && key(id) && known(id));
	return out;
}
