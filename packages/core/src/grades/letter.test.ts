// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { wholePercent } from './calc.js';
import { letterGrade } from './letter.js';

describe('wholePercent', () => {
	it("rounds 79.497 up like skyward's 79.50 (student report)", () => {
		expect(wholePercent(79.497)).toBe(80);
	});

	it('keeps 79.494 at 79 since skyward shows 79.49', () => {
		expect(wholePercent(79.494)).toBe(79);
	});

	it('rounds an exact half up', () => {
		expect(wholePercent(79.5)).toBe(80);
		expect(wholePercent(89.5)).toBe(90);
	});
});

describe('letterGrade', () => {
	it('uses the 2dp display before rounding to a whole percent', () => {
		expect(letterGrade(79.497)).toBe('B');
		expect(letterGrade(79.494)).toBe('C');
		expect(letterGrade(89.5)).toBe('A');
	});
});
