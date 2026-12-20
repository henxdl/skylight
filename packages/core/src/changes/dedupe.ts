// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import type { ChangeEvent, ChangeSet } from './diff.js';

// a retried sync can find the same change again, so every event gets stable keys and whatever the feed already holds is dropped
export function eventKeys(e: ChangeEvent): string[] {
	switch (e.type) {
		// the score is part of the key, an assignment re-scored twice in one sync window is two changes not one
		case 'grade': return e.items.map((i) => `${e.courseId}|${e.period}|${i.name}|${i.dueDate ?? ''}|${i.earned}/${i.possible}${i.kind === 'removed' || i.kind === 'ungraded' ? `|${i.kind}` : ''}`);
		case 'exam': return [`exam|${e.courseId}|${e.period}|${e.after}`];
		case 'attendance': return e.days.map((d) => `att|${d.id}`);
		case 'missing': return [`missing|${e.courseId}|${e.after}`];
		case 'message': return e.messages.map((m) => `msg|${m.id}`);
		case 'schedule': return [...e.added.map((a) => `add|${a}`), ...e.removed.map((r) => `drop|${r}`)];
	}
}

// only the newest feed entry is compared, a grade that flips back and forth is real news each time
export function dropSeen(set: ChangeSet, last: ChangeSet | undefined): ChangeSet | null {
	const seen = new Set((last?.events ?? []).flatMap(eventKeys));
	const events = set.events.filter((e) => eventKeys(e).some((k) => !seen.has(k)));
	return events.length ? { ...set, events } : null;
}
