// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { computeTermGrade, type CategoryWeightInput, type GradedItem } from './calc.js';
import { PLANO_GPA_CONFIG } from './gpa.config.js';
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
// anything higher on one assignment is a promise most students won't keep
const MAX_REALISTIC = 95;
const TARGETS: readonly number[] = [100, ...PLANO_GPA_CONFIG.scale.map((b) => b.min).filter((m) => m > 0)];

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

	for (const target of TARGETS) {
		if (target <= percent) break;
		const need = neededScore(items, weights, { category, possible: ASSUMED_POSSIBLE, target });
		if (need.status !== 'reachable') continue;
		const score = Math.ceil(need.earned);
		if (score <= MAX_REALISTIC) return { category, lost, target, score };
	}
	return { category, lost, target: null, score: null };
}
