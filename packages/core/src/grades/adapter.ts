// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import type { GradeBucketDetail } from '../skyward/grade-bucket-detail.js';
import type { CategoryWeightInput } from './calc.js';
import type { DatedItem } from './history.js';

export function bucketToEngine(detail: GradeBucketDetail): {
	items: DatedItem[];
	weights: CategoryWeightInput[] | null;
} {
	const items: DatedItem[] = [];
	for (const cat of detail.categories) {
		for (const a of cat.assignments) {
			items.push({
				id: a.assignmentId ?? `${cat.name}:${a.name}:${a.dueDate ?? ''}`,
				category: cat.name,
				dueDate: a.dueDate,
				earned: a.earned,
				possible: a.possible,
				...(a.noCount ? { noCount: true } : {})
			});
		}
	}
	const weights = (detail.weights ?? [])
		.filter((w) => w.weightPercent !== null)
		.map((w) => ({ category: w.category, weight: w.weightPercent! }));
	return { items, weights: weights.length ? weights : null };
}
