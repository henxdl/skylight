// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import type { ChangeEvent, ChangeSet, ItemChange } from './diff.js';
import type { Snapshot } from '../snapshot/types.js';

// what skyward's records say happened before we were watching, derived from the current snapshot
export interface HistorySet {
	// yyyy-mm-dd, the assignment's due date or the attendance day, never a made-up time of day
	date: string;
	events: ChangeEvent[];
}

// no real before/after exists for these, so the grade numbers stay null and the ui shows only the scores
export function buildHistory(snap: Snapshot, stored: readonly ChangeSet[]): HistorySet[] {
	const seenItems = new Set<string>();
	const seenDays = new Set<string>();
	for (const set of stored) {
		for (const e of set.events) {
			if (e.type === 'grade') for (const it of e.items) seenItems.add(it.id);
			else if (e.type === 'attendance') for (const d of e.days) seenDays.add(d.id);
		}
	}

	const byDate = new Map<string, ChangeEvent[]>();
	const push = (date: string, e: ChangeEvent) => {
		const list = byDate.get(date);
		if (list) list.push(e);
		else byDate.set(date, [e]);
	};

	for (const c of snap.courses) {
		for (const [period, p] of Object.entries(c.periods)) {
			// one event per course, period and day
			const days = new Map<string, ItemChange[]>();
			for (const a of p.assignments) {
				// ungraded, no-count and undated items have nothing to place on a timeline
				if (a.earned == null || a.possible == null || a.noCount || !a.dueDate) continue;
				if (seenItems.has(a.id)) continue;
				const it: ItemChange = {
					id: a.id,
					name: a.name,
					category: a.category,
					dueDate: a.dueDate,
					earned: a.earned,
					possible: a.possible,
					previous: null,
					kind: 'new'
				};
				const list = days.get(a.dueDate);
				if (list) list.push(it);
				else days.set(a.dueDate, [it]);
			}
			for (const [date, items] of days) {
				push(date, {
					type: 'grade',
					courseId: c.id,
					course: c.name,
					period,
					items,
					before: null,
					after: null,
					finalBefore: null,
					finalAfter: null,
					letterBefore: '',
					letterAfter: ''
				});
			}
		}
	}

	for (const d of snap.attendance?.days ?? []) {
		if (seenDays.has(d.id) || !d.marks.length) continue;
		push(d.date, { type: 'attendance', days: [d] });
	}

	return [...byDate]
		.sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0))
		.map(([date, events]) => ({ date, events }));
}
