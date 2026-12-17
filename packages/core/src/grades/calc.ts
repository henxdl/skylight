// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
// category-weighted grade calc, dropped categories renormalize to 100

export interface GradedItem {
	id: string;
	category: string;
	earned: number | null;
	possible: number | null;
	noCount?: boolean;
	// only ever set together with noCount, kept apart so the ui can say which
	dropped?: boolean;
	missing?: boolean;
}

export interface CategoryWeightInput {
	category: string;
	weight: number;
}

export interface CategoryResult {
	category: string;
	earned: number;
	possible: number;
	percent: number | null;
	weight: number;
	adjustedWeight: number | null;
}

export interface TermResult {
	percent: number | null;
	categories: CategoryResult[];
	unweightedCategories: string[];
}

const norm = (s: string): string => s.trim().toLowerCase();

export function computeTermGrade(
	items: readonly GradedItem[],
	weights: readonly CategoryWeightInput[] | null
): TermResult {
	const tbl: CategoryWeightInput[] = weights?.length ? [...weights] : [{ category: 'All', weight: 100 }];
	const single = !weights?.length;

	const sums = new Map<string, { earned: number; possible: number }>();
	for (const w of tbl) sums.set(norm(w.category), { earned: 0, possible: 0 });

	const unweighted = new Set<string>();
	for (const it of items) {
		if (it.noCount || it.earned === null || it.possible === null) continue;
		const key = single ? 'all' : norm(it.category);
		const s = sums.get(key);
		if (!s) {
			unweighted.add(it.category);
			continue;
		}
		s.earned += it.earned;
		s.possible += it.possible;
	}

	const withData = tbl.filter((w) => (sums.get(norm(w.category))?.possible ?? 0) > 0);
	const totW = withData.reduce((a, w) => a + w.weight, 0);

	const categories: CategoryResult[] = tbl.map((w) => {
		const s = sums.get(norm(w.category))!;
		const has = s.possible > 0;
		return {
			category: w.category,
			earned: s.earned,
			possible: s.possible,
			percent: has ? (s.earned / s.possible) * 100 : null,
			weight: w.weight,
			adjustedWeight: has && totW > 0 ? (w.weight / totW) * 100 : null
		};
	});

	const percent =
		withData.length === 0 || totW <= 0
			? null
			: categories.reduce((a, c) => a + (c.percent ?? 0) * ((c.adjustedWeight ?? 0) / 100), 0);

	return { percent, categories, unweightedCategories: [...unweighted] };
}

// skyward displays term grades to two decimal places
export const round = (n: number, dp = 2): number => {
	const f = 10 ** dp;
	return Math.round((n + Number.EPSILON) * f) / f;
};

// skyward rounds its 2dp display, not the raw value, so 79.497 shows as 79.50 and then 80
export const wholePercent = (p: number): number => Math.round(round(p, 2));
