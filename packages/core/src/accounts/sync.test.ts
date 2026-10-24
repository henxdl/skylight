// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { rollupDue } from './sync.js';

const at = (iso: string) => Date.parse(iso);

describe('rollupDue', () => {
	it('runs on one of the four slot 0 ticks in an hour', () => {
		const ticks = ['00', '15', '30', '45'].map((m) => rollupDue([0], 15, at(`2026-10-31T14:${m}:00Z`)));
		expect(ticks).toEqual([true, false, false, false]);
	});

	it('still runs when the top of the hour tick arrives late or merged with skipped slots', () => {
		expect(rollupDue([0], 15, at('2026-10-31T14:14:59Z'))).toBe(true);
		expect(rollupDue([3, 0, 4], 15, at('2026-10-31T14:04:00Z'))).toBe(true);
	});

	it('ignores ticks without slot 0', () => {
		expect(rollupDue([1, 2], 15, at('2026-10-31T14:01:00Z'))).toBe(false);
	});

	it('leaves it to the next hour when a tick is a whole window late', () => {
		expect(rollupDue([0], 15, at('2026-10-31T14:15:00Z'))).toBe(false);
		expect(rollupDue([0], 15, at('2026-10-31T15:00:00Z'))).toBe(true);
	});
});
