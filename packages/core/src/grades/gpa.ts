// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { wholePercent } from './calc.js';
import { PLANO_GPA_CONFIG, type GpaConfig } from './gpa.config.js';

export interface GpaCourse {
	name: string;
	percent: number | null | undefined;
	credit: number;
	school?: string;
	schoolYear?: string;
	// false = still in progress, omitted means finished
	finished?: boolean;
}

// finished semesters only, vs including the one in progress
export interface GpaValue {
	finished: number | null;
	withCurrent: number | null;
}

export interface GpaReport {
	ranked: GpaValue;
	cumulative: GpaValue;
	unweighted: GpaValue;
}

// rounds to a whole percent first, like report cards do
export function basePoints(percent: number, config: GpaConfig = PLANO_GPA_CONFIG): number {
	const p = wholePercent(percent);
	for (const band of config.scale) if (p >= band.min) return band.points;
	return 0;
}

export function weightedPoints(
	name: string,
	percent: number,
	config: GpaConfig = PLANO_GPA_CONFIG,
	schoolYear?: string
): number {
	const base = basePoints(percent, config);
	const bonus =
		base >= config.bonusMinBasePoints
			? (config.levelBonus[config.classify(name, schoolYear)] ?? 0)
			: 0;
	return base + bonus;
}

// transcripts round the decimal value half up, a binary 4.315 sits just under it and would show 4.31
export const roundGpa = (n: number): number => Math.round(n * 100 + 1e-9) / 100;

// false for anything the gpa ignores: excluded course types and middle school work
export function countsInGpa(c: Pick<GpaCourse, 'name' | 'school' | 'schoolYear'>, config: GpaConfig = PLANO_GPA_CONFIG): boolean {
	return !config.excludedFromGpa(c.name, c.schoolYear) && !(c.school && config.excludedAtSchool(c.name, c.school, c.schoolYear));
}

// the figure every gpa leads with, the semester in progress included
export const headline = (v: GpaValue): number | null => v.withCurrent ?? v.finished;

type Counted = GpaCourse & { percent: number };

function avg(
	courses: readonly GpaCourse[],
	points: (c: Counted) => number,
	include: (c: GpaCourse) => boolean
): number | null {
	let sum = 0;
	let credits = 0;
	for (const c of courses) {
		if (typeof c.percent !== 'number' || c.credit <= 0 || !include(c)) continue;
		sum += points(c as Counted) * c.credit;
		credits += c.credit;
	}
	return credits > 0 ? sum / credits : null;
}

// best n semesters of each subject by weighted points, then one average over everything kept
function bestPerSubject(
	pool: readonly GpaCourse[],
	config: GpaConfig,
	weighted: (c: Counted) => number
): GpaCourse[] {
	const by = new Map<number, Counted[]>();
	for (const c of pool) {
		if (typeof c.percent !== 'number' || c.credit <= 0 || !countsInGpa(c, config)) continue;
		const subj = config.rankSubject(c.name);
		if (subj != null) by.set(subj, [...(by.get(subj) ?? []), c as Counted]);
	}
	return [...by.values()].flatMap((l) => l.sort((a, b) => weighted(b) - weighted(a)).slice(0, config.rankBest ?? l.length));
}

// prior = earlier years (always finished), current = this year's in-progress semesters
export function computeGpaReport(
	current: readonly GpaCourse[],
	prior: readonly GpaCourse[] = [],
	config: GpaConfig = PLANO_GPA_CONFIG
): GpaReport {
	const counts = (c: GpaCourse) => countsInGpa(c, config);
	const isFinished = (c: GpaCourse) => c.finished !== false;
	const weighted = (c: Counted) => weightedPoints(c.name, c.percent, config, c.schoolYear);
	const base = (c: Counted) => basePoints(c.percent, config);

	const all = [...prior, ...current];
	const uwPool = config.unweightedScope === 'all' ? all : current;
	const both = (
		pool: readonly GpaCourse[],
		points: (c: Counted) => number,
		include: (c: GpaCourse) => boolean
	): GpaValue => ({
		finished: avg(pool, points, (c) => include(c) && isFinished(c)),
		withCurrent: avg(pool, points, include)
	});

	return {
		ranked:
			config.rankBest == null
				? both(all, weighted, (c) => counts(c) && config.countsForRank(c.name))
				: {
						finished: avg(bestPerSubject(all.filter(isFinished), config, weighted), weighted, () => true),
						withCurrent: avg(bestPerSubject(all, config, weighted), weighted, () => true)
					},
		cumulative: both(all, weighted, counts),
		unweighted: both(uwPool, base, counts)
	};
}
