// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import type { SyncProgress, SyncStage } from './types.js';

export interface CourseStep {
	label: string;
	n: number;
	of: number;
}

// HttpClient takes onTrace only at construction, so the meter listens through this
export interface RequestTap {
	fire: () => void;
	on: (() => void) | null;
}

// a continuation resumes the session (1) and rereads the grid (3) before any bucket
export const CONTINUE_COST = 4;

export function requestTap(): RequestTap {
	const t: RequestTap = { fire: () => t.on?.(), on: null };
	return t;
}

export function outlook(used: number, rest: number, budget: number): number {
	const left = rest - Math.max(0, Math.min(rest, budget - used));
	if (left <= 0) return used + rest;
	return used + rest + Math.ceil(left / Math.max(1, budget - CONTINUE_COST)) * CONTINUE_COST;
}

export class SyncMeter {
	readonly #http: { readonly totalRequests: number };
	readonly #budget: number;
	readonly #ahead: () => number;
	readonly #emit: (p: SyncProgress) => void;
	#stage: SyncStage = 'auth';
	#course: CourseStep | null = null;
	#cost = 0;
	#from = 0;
	#planned = false;

	// ahead: what the steps after the current one still cost, deferred ones included
	constructor(http: { readonly totalRequests: number }, budget: number, ahead: () => number, emit: (p: SyncProgress) => void) {
		this.#http = http;
		this.#budget = budget;
		this.#ahead = ahead;
		this.#emit = emit;
	}

	step(stage: SyncStage, cost: number, course: CourseStep | null = null): void {
		this.#stage = stage;
		this.#course = course;
		this.#cost = cost;
		this.#from = this.#http.totalRequests;
		this.tick();
	}

	get stage(): SyncStage {
		return this.#stage;
	}

	plan(): void {
		this.#planned = true;
	}

	tick = (): void => {
		const used = this.#http.totalRequests;
		const left = Math.max(0, this.#cost - (used - this.#from));
		this.#emit({
			stage: this.#stage,
			done: used,
			total: outlook(used, left + this.#ahead(), this.#budget),
			planned: this.#planned,
			left,
			...(this.#course ?? {})
		});
	};
}
