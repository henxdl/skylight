// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// module memory not history state, so a back, forward or reload can't pulse the entry again
let pending: readonly string[] | null = null;

export function aimAttendance(dayIds: readonly string[]): void {
	pending = dayIds;
}

export function takeAttendanceAim(): readonly string[] | null {
	const ids = pending;
	pending = null;
	return ids;
}
