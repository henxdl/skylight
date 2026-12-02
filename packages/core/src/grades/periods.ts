// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
// S1/S2 = 80% avg(nine-weeks) + 20% exam, FIN = avg(S1, S2); blend inferred from academic history
import { round, wholePercent } from './calc.js';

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

export type NeededExam =
	| { status: 'already-met' }
	| { status: 'reachable'; exam: number }
	| { status: 'unreachable'; best: number };

export function neededExam(avg: number, weight: number, target: number, max = 100): NeededExam {
	const at = (x: number): number => (1 - weight) * avg + weight * x;
	if (at(0) >= target) return { status: 'already-met' };
	if (at(max) < target) return { status: 'unreachable', best: Math.round(at(max) * 100) / 100 };
	let cents = Math.ceil(((target - (1 - weight) * avg) / weight) * 100 - 1e-9) / 100;
	while (at(cents) < target && cents < max) cents = Math.round((cents + 0.01) * 100) / 100;
	return { status: 'reachable', exam: Math.min(cents, max) };
}

// report cards show the whole percent, so a target counts once the semester rounds up to it
export function neededExamFor(avg: number, weight: number, target: number, max = 100): NeededExam {
	const at = (cents: number): number => (1 - weight) * avg + (weight * cents) / 100;
	const hit = (cents: number): boolean => wholePercent(at(cents)) >= target;
	const top = Math.round(max * 100);
	if (hit(0)) return { status: 'already-met' };
	if (!hit(top)) return { status: 'unreachable', best: round(at(top), 2) };
	const est = Math.ceil(((target - 0.505 - (1 - weight) * avg) / weight) * 100);
	let c = Math.min(top, Math.max(0, est));
	while (c > 0 && hit(c - 1)) c--;
	while (!hit(c)) c++;
	return { status: 'reachable', exam: c / 100 };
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
