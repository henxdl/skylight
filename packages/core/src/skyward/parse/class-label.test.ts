// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { labelSemester, periodOf } from './class-label.js';
import { weekdayRotationCode } from '../calendar.js';

describe('periodOf', () => {
	it('reads the period off real plano grid labels', () => {
		expect(periodOf('Period 3 - Year')).toBe('3');
		expect(periodOf('Period 0 - Year')).toBe('0');
		expect(periodOf('Period 5 - Sem')).toBe('5');
	});

	it('keeps a lettered period and drops a leading zero', () => {
		expect(periodOf('Period 3A - S1')).toBe('3A');
		expect(periodOf('Period 03 - Year')).toBe('3');
		expect(periodOf('Per. 7 - S2')).toBe('7');
	});

	it('is null for an empty or period-less label', () => {
		expect(periodOf('')).toBeNull();
		expect(periodOf('Year')).toBeNull();
	});
});

describe('labelSemester', () => {
	it('pins a class to a semester only when the label numbers it', () => {
		expect(labelSemester('Period 3A - S1')).toBe('S1');
		expect(labelSemester('Period 2 - Sem 2')).toBe('S2');
		expect(labelSemester('Period 5 - Sem')).toBeNull();
		expect(labelSemester('Period 1 - Year')).toBeNull();
		expect(labelSemester('')).toBeNull();
	});
});

describe('weekdayRotationCode', () => {
	it('reads the weekday from the date itself, whatever timezone the machine is in', () => {
		expect(weekdayRotationCode('2026-09-17')).toBe('R');
		expect(weekdayRotationCode('2026-09-14')).toBe('M');
		expect(weekdayRotationCode('2026-09-19')).toBeNull();
	});
});
