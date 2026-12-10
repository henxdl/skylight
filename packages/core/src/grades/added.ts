// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
// classes skyward doesn't list (dual credit is graded in canvas), typed in by the student

export type AddedLevel = 'regular' | 'honors' | 'ap';

export interface AddedCourse {
	id: string;
	label: string;
	level: AddedLevel;
	S1: number | null;
	S2: number | null;
}

export const MAX_ADDED = 12;
export const MAX_ADDED_LABEL = 60;
export const MAX_ADDED_PCT = 110;
const ID = /^add-\d{1,6}$/;
const LEVELS: ReadonlySet<string> = new Set(['regular', 'honors', 'ap']);

const isLevel = (v: unknown): v is AddedLevel => typeof v === 'string' && LEVELS.has(v);
const pct = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= MAX_ADDED_PCT ? v : null);

export function readAddedCourses(v: unknown): AddedCourse[] {
	if (!Array.isArray(v)) return [];
	const out: AddedCourse[] = [];
	const seen = new Set<string>();
	for (const x of v.slice(0, MAX_ADDED)) {
		if (!x || typeof x !== 'object') continue;
		const r = x as Record<string, unknown>;
		if (typeof r.id !== 'string' || !ID.test(r.id) || seen.has(r.id)) continue;
		seen.add(r.id);
		out.push({
			id: r.id,
			label: typeof r.label === 'string' ? r.label.slice(0, MAX_ADDED_LABEL) : '',
			level: isLevel(r.level) ? r.level : 'regular',
			S1: pct(r.S1),
			S2: pct(r.S2)
		});
	}
	return out;
}
