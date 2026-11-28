// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { wholePercent } from '@skylight/core';

export function gradeColor(percent: number | null | undefined): string {
	if (percent == null) return 'var(--text-3)';
	const t = Math.max(0, Math.min(1, (percent - 60) / 40));
	const hue = Math.round(t * 130);
	return `hsl(${hue} var(--grade-s, 60%) var(--grade-l, 42%))`;
}

const LETTER_SCALE: ReadonlyArray<{ min: number; label: string }> = [
	{ min: 97, label: 'A+' },
	{ min: 93, label: 'A' },
	{ min: 90, label: 'A-' },
	{ min: 87, label: 'B+' },
	{ min: 83, label: 'B' },
	{ min: 80, label: 'B-' },
	{ min: 77, label: 'C+' },
	{ min: 73, label: 'C' },
	{ min: 70, label: 'C-' }
];

export function letter(percent: number | null | undefined): string {
	if (percent == null) return '–';
	const p = wholePercent(percent);
	return LETTER_SCALE.find((t) => p >= t.min)?.label ?? 'F';
}
