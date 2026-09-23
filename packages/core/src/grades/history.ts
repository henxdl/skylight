// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { computeTermGrade, type CategoryWeightInput, type GradedItem } from './calc.js';

export interface DatedItem extends GradedItem {
	// yyyy-mm-dd, items without one can't be placed on the timeline
	dueDate: string | null;
}

export interface HistoryPoint {
	date: string;
	percent: number;
}

// replays assignments oldest-first, one point per due date, later items on the same day win
export function gradeHistory(
	items: readonly DatedItem[],
	weights: readonly CategoryWeightInput[] | null
): HistoryPoint[] {
	const graded = items
		.filter((i): i is DatedItem & { dueDate: string } => i.dueDate !== null && !i.noCount && i.earned !== null && i.possible !== null)
		.sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0));

	const points: HistoryPoint[] = [];
	const seen: GradedItem[] = [];
	for (let i = 0; i < graded.length; i++) {
		seen.push(graded[i]!);
		const next = graded[i + 1];
		if (next && next.dueDate === graded[i]!.dueDate) continue;
		const { percent } = computeTermGrade(seen, weights);
		if (percent !== null) points.push({ date: graded[i]!.dueDate, percent });
	}
	return points;
}
