import { describe, expect, it } from 'vitest';
import { letter } from './color';
import { fmtGrade } from './derive';

describe('letter', () => {
	it("shows 79.497 as a B- like skyward's 79.50 (student report)", () => {
		expect(letter(79.497)).toBe('B-');
		expect(fmtGrade(79.497)).toBe('80%');
	});

	it('keeps 79.494 a C+', () => {
		expect(letter(79.494)).toBe('C+');
		expect(fmtGrade(79.494)).toBe('79%');
	});

	it('makes 89.5 an A-', () => {
		expect(letter(89.5)).toBe('A-');
	});
});
