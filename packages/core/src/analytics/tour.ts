// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import type { AnalyticsRow } from './analytics.js';

// tour counters ride the same daily counts table: event 'tour' (totals) and 'tour-step' ("<i>:<stat>")

// one view of one step, longer than this is an idle tab and gets capped
export const TOUR_MAX_VIEW_MS = 600_000;
export const TOUR_MAX_STEPS = 20;
export const TOUR_EXITS = ['next', 'back', 'skip', 'hide'] as const;
export type TourExit = (typeof TOUR_EXITS)[number];

export interface TourEvent {
	event: 'tour' | 'tour-step';
	detail: string;
	n: number;
}

const INT = /^\d{1,9}$/;

// "start", "replay", "done:<ms>", "skip:<steps seen>" or "step:<i>:<ms>:<exit>"; anything else is null
export function parseTour(detail: string): TourEvent[] | null {
	if (detail === 'start' || detail === 'replay') return [{ event: 'tour', detail, n: 1 }];
	const p = detail.split(':');
	if (p[0] === 'done' && p.length === 2 && INT.test(p[1]!)) {
		const ms = Math.min(Number(p[1]), TOUR_MAX_VIEW_MS * TOUR_MAX_STEPS);
		return [
			{ event: 'tour', detail: 'done', n: 1 },
			{ event: 'tour', detail: 'done-ms', n: ms }
		];
	}
	if (p[0] === 'skip' && p.length === 2 && INT.test(p[1]!)) {
		const seen = Math.min(Number(p[1]), TOUR_MAX_STEPS);
		return [
			{ event: 'tour', detail: 'skip', n: 1 },
			{ event: 'tour', detail: 'skip-steps', n: seen }
		];
	}
	if (p[0] === 'step' && p.length === 4 && INT.test(p[1]!) && INT.test(p[2]!)) {
		const i = Number(p[1]);
		const exit = p[3] as TourExit;
		if (i >= TOUR_MAX_STEPS || !TOUR_EXITS.includes(exit)) return null;
		return [
			{ event: 'tour-step', detail: `${i}:shown`, n: 1 },
			{ event: 'tour-step', detail: `${i}:ms`, n: Math.min(Number(p[2]), TOUR_MAX_VIEW_MS) },
			{ event: 'tour-step', detail: `${i}:${exit}`, n: 1 }
		];
	}
	return null;
}

export interface TourStepStats {
	step: number;
	shown: number;
	ms: number;
	next: number;
	back: number;
	skip: number;
	hide: number;
}

export interface TourSummary {
	started: number;
	replays: number;
	completed: number;
	skipped: number;
	steps: TourStepStats[];
	// null when there is nothing to average
	completionRate: number | null;
	avgStepsBeforeSkip: number | null;
	avgCompleteMs: number | null;
}

const avg = (sum: number, n: number): number | null => (n > 0 ? sum / n : null);

export function summarizeTour(rows: readonly AnalyticsRow[], fromDay = ''): TourSummary {
	const t = new Map<string, number>();
	const steps = new Map<number, TourStepStats>();
	for (const r of rows) {
		if (r.day < fromDay) continue;
		if (r.event === 'tour') t.set(r.detail, (t.get(r.detail) ?? 0) + r.n);
		else if (r.event === 'tour-step') {
			const [i, stat] = r.detail.split(':');
			const k = Number(i);
			if (!Number.isInteger(k) || !stat) continue;
			const s = steps.get(k) ?? { step: k, shown: 0, ms: 0, next: 0, back: 0, skip: 0, hide: 0 };
			if (stat in s && stat !== 'step') s[stat as Exclude<keyof TourStepStats, 'step'>] += r.n;
			steps.set(k, s);
		}
	}
	const started = t.get('start') ?? 0;
	const completed = t.get('done') ?? 0;
	const skipped = t.get('skip') ?? 0;
	return {
		started,
		replays: t.get('replay') ?? 0,
		completed,
		skipped,
		steps: [...steps.values()].sort((a, b) => a.step - b.step),
		completionRate: started > 0 ? completed / started : null,
		avgStepsBeforeSkip: avg(t.get('skip-steps') ?? 0, skipped),
		avgCompleteMs: avg(t.get('done-ms') ?? 0, completed)
	};
}
