// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { computeTermGrade, type CategoryWeightInput, type GradedItem } from './calc.js';

export interface WhatIf<T extends GradedItem = GradedItem> {
	// earned: null marks the assignment ungraded
	edits: Readonly<Record<string, { earned?: number | null; possible?: number | null }>>;
	deleted: readonly string[];
	added: readonly T[];
}

// scores below zero make no sense, so edits and hypotheticals stay at 0 or above
const nonNeg = (n: number | null | undefined): number | null => (n == null ? null : Math.max(0, n));

const clamped = <T extends GradedItem>(it: T): T => ({
	...it,
	earned: nonNeg(it.earned),
	possible: nonNeg(it.possible)
});
export function applyWhatIf<T extends GradedItem>(items: readonly T[], w: Partial<WhatIf<T>>): T[] {
	const deleted = new Set(w.deleted ?? []);
	const out: T[] = [];
	for (const it of items) {
		if (deleted.has(it.id)) continue;
		const e = w.edits?.[it.id];
		if (!e) {
			out.push(it);
			continue;
		}
		out.push({
			...it,
			...('earned' in e ? { earned: nonNeg(e.earned) } : {}),
			...('possible' in e ? { possible: nonNeg(e.possible) } : {})
		});
	}
	return [...out, ...(w.added ?? []).map(clamped)];
}

export type NeededScore =
	| { status: 'already-met'; earned: 0 }
	| { status: 'reachable'; earned: number }
	| { status: 'unreachable'; best: number | null };

export interface NeededScoreQuery {
	category: string;
	possible: number;
	target: number;
	// defaults to possible, raise for extra credit
	maxEarned?: number;
}

// bisects since term grade is non-decreasing in the new score, also handles a category with no grades yet
export function neededScore(
	items: readonly GradedItem[],
	weights: readonly CategoryWeightInput[] | null,
	q: NeededScoreQuery
): NeededScore {
	const at = (x: number): number | null =>
		computeTermGrade(
			[...items, { id: '__needed__', category: q.category, earned: x, possible: q.possible }],
			weights
		).percent;

	const max = q.maxEarned ?? q.possible;
	const atZero = at(0);
	if (atZero !== null && atZero >= q.target) return { status: 'already-met', earned: 0 };

	const atMax = at(max);
	if (atMax === null || atMax < q.target) return { status: 'unreachable', best: atMax };

	let lo = 0;
	let hi = max;
	for (let i = 0; i < 60; i++) {
		const mid = (lo + hi) / 2;
		if ((at(mid) ?? -Infinity) >= q.target) hi = mid;
		else lo = mid;
	}
	let cents = Math.ceil(hi * 100 - 1e-9) / 100;
	while ((at(cents) ?? -Infinity) < q.target && cents < max) cents = Math.round((cents + 0.01) * 100) / 100;
	return { status: 'reachable', earned: Math.min(cents, max) };
}
