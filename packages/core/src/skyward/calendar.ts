// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.

// weekday-labeled rotation (M T W R F, plano isd), weekends null; an A/B rotation district would need a calendar lookup instead
export function weekdayRotationCode(isoDate: string): string | null {
	const dow = new Date(`${isoDate}T00:00:00Z`).getUTCDay();
	return ['', 'M', 'T', 'W', 'R', 'F'][dow] || null;
}
