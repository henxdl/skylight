import { describe, expect, it } from 'vitest';
import { numbersAreGrounded } from './grounded.js';

const facts = 'Calculus BC AP: 91.5\nSpanish 4 AP: 93.3\nCalculus BC AP: 100 on Unit 2 Exam · Ovr 90.3 → 91.5';

describe('numbersAreGrounded', () => {
	it('accepts numbers from the facts, and those numbers rounded', () => {
		expect(numbersAreGrounded('100 on the new Unit 2 Exam. Overall 90 to 92.', facts)).toBe(true);
		expect(numbersAreGrounded('Calculus is at 91.5 and Spanish 4 at 93.3.', facts)).toBe(true);
		expect(numbersAreGrounded('Nothing has changed.', facts)).toBe(true);
	});

	it('rejects a figure that is nowhere in the facts', () => {
		expect(numbersAreGrounded('A 2.5 point increase.', facts)).toBe(false);
		expect(numbersAreGrounded('English 85 and Biology 92.', facts)).toBe(false);
	});

	it('does not accept a wrong nearby number', () => {
		expect(numbersAreGrounded('Overall 90 to 95.', facts)).toBe(false);
	});
});
