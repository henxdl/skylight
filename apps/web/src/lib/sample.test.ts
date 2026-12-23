// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import {
	CALC,
	COURSES,
	GOAL,
	MOVES,
	QUIZ,
	RATES,
	UNIT_1,
	UNIT_2,
	round1,
	semOf,
	signed,
	weighted
} from './marketing/sample';

describe('the marketing sample student', () => {
	it('gets 98.7 in calculus from the listed scores', () => {
		expect(CALC).toEqual({ major: 98.5, minor: 99, now: 98.7, beforeExam: 97.8, beforeQuiz: 98.2, whatIf: 96.6 });
	});

	it('needs a 90 on the next major to finish at 97', () => {
		const next = { name: 'next', earned: GOAL.need, possible: 100 };
		expect(weighted([UNIT_1, UNIT_2, next], [QUIZ, RATES])).toBeCloseTo(GOAL.target, 6);
	});

	it('averages both nine weeks into the semester', () => {
		expect(COURSES.map(semOf)).toEqual([97.4, 87.3, 94.2, 84.7, 92.7, 98.7]);
	});

	it('shows moves that match their before and after', () => {
		expect(Object.values(MOVES).map((m) => signed(round1(m.to - m.from)))).toEqual(['+0.9', '−0.4', '+0.8', '−0.5']);
	});

	it('ends each move on the grade the dashboard shows', () => {
		for (const m of [MOVES.exam, MOVES.lab, MOVES.essay]) {
			expect(m.to).toBe(COURSES.find((c) => c.name === m.course)?.nw2);
		}
	});
});
