// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { computeTermGrade, type CategoryWeightInput, type GradedItem } from './calc.js';
import { neededScore } from './whatif.js';

export interface ImproveTip {
	category: string;
	// points this category takes off the term grade
	lost: number;
	target: number | null;
	score: number | null;
}

const MIN_LOST = 0.25;
const ASSUMED_POSSIBLE = 100;

export function improveTip(items: readonly GradedItem[], weights: readonly CategoryWeightInput[] | null): ImproveTip | null {
	const { percent, categories } = computeTermGrade(items, weights);
	if (percent == null) return null;

	let category = '';
	let lost = 0;
	for (const c of categories) {
		if (c.percent == null || c.adjustedWeight == null) continue;
		const gap = ((100 - c.percent) * c.adjustedWeight) / 100;
		if (gap > lost) {
			category = c.category;
			lost = gap;
		}
	}
	if (lost < MIN_LOST) return null;

	// letters round, so a 89.5 already shows an A
	const shown = Math.round(percent);
	const target = shown >= 90 ? null : Math.max(60, (Math.floor(shown / 10) + 1) * 10);
	if (target === null) return { category, lost, target, score: null };
	const need = neededScore(items, weights, { category, possible: ASSUMED_POSSIBLE, target });
	return { category, lost, target, score: need.status === 'reachable' ? Math.ceil(need.earned) : null };
}
