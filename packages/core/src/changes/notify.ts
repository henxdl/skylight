// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import type { ChangeEvent, ChangeSet } from './diff.js';

export type NotifyKind = 'grade' | 'missing' | 'attendance' | 'message';
export type NotifyPrefs = Record<NotifyKind, boolean>;

export const NOTIFY_KINDS: readonly NotifyKind[] = ['grade', 'missing', 'attendance', 'message'];
export const DEFAULT_NOTIFY: NotifyPrefs = { grade: true, missing: true, attendance: true, message: true };

export function readNotifyPrefs(v: unknown): NotifyPrefs {
	const out = { ...DEFAULT_NOTIFY };
	if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
	const r = v as Record<string, unknown>;
	for (const k of NOTIFY_KINDS) {
		const b = r[k];
		if (typeof b === 'boolean') out[k] = b;
	}
	return out;
}

const shows = (e: ChangeEvent, prefs: NotifyPrefs): boolean => e.type === 'schedule' || prefs[e.type === 'exam' ? 'grade' : e.type];

export function notifyFilter(set: ChangeSet, prefs: NotifyPrefs): ChangeSet | null {
	const events = set.events.filter((e) => shows(e, prefs));
	return events.length ? { ...set, events } : null;
}
