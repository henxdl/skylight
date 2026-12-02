// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { wholePercent } from './calc.js';
import { neededExam, neededExamFor, rollUpPeriods, PLANO_PERIOD_RULES } from './periods.js';

const sem = (avg: number, exam: number): number =>
	rollUpPeriods({ NW1: avg, NW2: avg, SE1: exam }, PLANO_PERIOD_RULES).S1!;

describe('neededExam', () => {
	it('finds the exam score that lifts an 88.75 average to a 90', () => {
		expect(neededExam(88.75, 0.2, 90)).toEqual({ status: 'reachable', exam: 95 });
	});

	it('needs a perfect exam to turn an 87.5 average into a 90', () => {
		expect(neededExam(87.5, 0.2, 90)).toEqual({ status: 'reachable', exam: 100 });
	});

	it('rounds up to the cent so the semester actually reaches the target', () => {
		expect(neededExam(87.333, 0.2, 89.5)).toEqual({ status: 'reachable', exam: 98.17 });
		expect(sem(87.333, 98.17)).toBeGreaterThanOrEqual(89.5);
		expect(sem(87.333, 98.16)).toBeLessThan(89.5);
	});

	it('says unreachable with the best possible semester when a 100 is not enough', () => {
		expect(neededExam(80, 0.2, 90)).toEqual({ status: 'unreachable', best: 84 });
	});

	it('says already met when even a zero keeps the target', () => {
		expect(neededExam(95, 0.2, 70)).toEqual({ status: 'already-met' });
	});
});

describe('neededExamFor', () => {
	it('aims for the score that rounds to the target on the report card (89.5 and 88.0 nine weeks, a 90)', () => {
		expect(neededExamFor(88.75, 0.2, 90)).toEqual({ status: 'reachable', exam: 92.48 });
		expect(wholePercent(sem(88.75, 92.48))).toBe(90);
		expect(wholePercent(sem(88.75, 92.47))).toBe(89);
	});

	it('counts a 99.50 semester as a 100', () => {
		expect(neededExamFor(99.5, 0.2, 100)).toEqual({ status: 'reachable', exam: 99.48 });
		expect(wholePercent(sem(99.5, 99.48))).toBe(100);
		expect(wholePercent(sem(99.5, 99.47))).toBe(99);
	});

	it('says unreachable with the best semester when even a 100 rounds short', () => {
		expect(neededExamFor(80, 0.2, 90)).toEqual({ status: 'unreachable', best: 84 });
	});

	it('says already met when a zero still rounds to the target', () => {
		expect(neededExamFor(87.5, 0.2, 70)).toEqual({ status: 'already-met' });
		expect(neededExamFor(86.8, 0.2, 70)).toEqual({ status: 'reachable', exam: 0.28 });
	});
});
