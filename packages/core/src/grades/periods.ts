// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// S1/S2 = 80% avg(nine-weeks) + 20% exam, FIN = avg(S1, S2); blend inferred from academic history

export interface DerivedPeriod {
	id: string;
	average: readonly string[];
	exam?: { id: string; weight: number };
}

export interface PeriodRules {
	derived: readonly DerivedPeriod[];
}

export const PLANO_PERIOD_RULES: PeriodRules = {
	derived: [
		{ id: 'S1', average: ['NW1', 'NW2'], exam: { id: 'SE1', weight: 0.2 } },
		{ id: 'S2', average: ['NW3', 'NW4'], exam: { id: 'SE2', weight: 0.2 } },
		{ id: 'FIN', average: ['S1', 'S2'] }
	]
};

export function rollUpPeriods(
	inputs: Readonly<Record<string, number | null | undefined>>,
	rules: PeriodRules
): Record<string, number | null> {
	const out: Record<string, number | null> = {};
	for (const [k, v] of Object.entries(inputs)) out[k] = v ?? null;
	for (const d of rules.derived) {
		const vals = d.average.map((id) => out[id]).filter((v): v is number => typeof v === 'number');
		if (!vals.length) {
			out[d.id] = null;
			continue;
		}
		const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
		const exam = d.exam ? out[d.exam.id] : null;
		out[d.id] = d.exam && typeof exam === 'number' ? (1 - d.exam.weight) * avg + d.exam.weight * exam : avg;
	}
	return out;
}

// exam scores are recorded on the grid, not computed like the nine-weeks
export function examInputs(
	grid: Readonly<Record<string, { percent: number | null } | undefined>>,
	rules: PeriodRules
): Record<string, number | null> {
	const out: Record<string, number | null> = {};
	for (const d of rules.derived) if (d.exam) out[d.exam.id] = grid[d.exam.id]?.percent ?? null;
	return out;
}
