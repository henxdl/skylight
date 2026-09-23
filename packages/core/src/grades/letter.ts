// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// rounds like skyward displays semester and final grades
export function letterGrade(percent: number | null | undefined): string {
	if (percent == null) return '–';
	const p = Math.round(percent);
	return p >= 90 ? 'A' : p >= 80 ? 'B' : p >= 70 ? 'C' : p >= 60 ? 'D' : 'F';
}
