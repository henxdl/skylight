// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import type { GradeBucketDetail } from '../skyward/grade-bucket-detail.js';
import type { BucketCategory } from '../skyward/parse/grade-bucket.js';
import type { CategoryWeightInput } from './calc.js';
import type { DatedItem } from './history.js';

// one id per bucket row in display order; unlinked rows fall back to category:name:due, and a repeat of that
// gets :2, :3 so what-if deletes and keyed lists don't treat two rows as one
export function bucketIds(categories: readonly BucketCategory[]): string[] {
	const seen = new Map<string, number>();
	const out: string[] = [];
	for (const cat of categories) {
		for (const a of cat.assignments) {
			if (a.assignmentId) {
				out.push(a.assignmentId);
				continue;
			}
			const id = `${cat.name}:${a.name}:${a.dueDate ?? ''}`;
			const n = (seen.get(id) ?? 0) + 1;
			seen.set(id, n);
			out.push(n > 1 ? `${id}:${n}` : id);
		}
	}
	return out;
}

export function bucketToEngine(detail: GradeBucketDetail): {
	items: DatedItem[];
	weights: CategoryWeightInput[] | null;
} {
	const ids = bucketIds(detail.categories);
	const items: DatedItem[] = [];
	for (const cat of detail.categories) {
		for (const a of cat.assignments) {
			items.push({
				id: ids[items.length]!,
				category: cat.name,
				dueDate: a.dueDate,
				earned: a.earned,
				possible: a.possible,
				...(a.noCount ? { noCount: true } : {}),
				...(a.dropped ? { dropped: true } : {}),
				...(a.missing ? { missing: true } : {})
			});
		}
	}
	const weights = (detail.weights ?? [])
		.filter((w) => w.weightPercent !== null)
		.map((w) => ({ category: w.category, weight: w.weightPercent! }));
	return { items, weights: weights.length ? weights : null };
}
