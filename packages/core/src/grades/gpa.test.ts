import { describe, expect, it } from 'vitest';
import { basePoints, computeGpaReport, weightedPoints, type GpaCourse } from './gpa.js';
import { PLANO_GPA_CONFIG as CFG, overrideApplies } from './gpa.config.js';

describe('base scale: 4.0 for an A down to 0 below 60', () => {
	it.each([[100, 4], [90, 4], [89, 3], [80, 3], [79, 2], [70, 2], [69, 1], [60, 1], [59, 0]])('%d%% is %f points', (percent, points) => {
		expect(basePoints(percent)).toBe(points);
	});
});

describe('level weighting: honors +0.5, AP +1.0, none for a failing grade', () => {
	it('classifies course names', () => {
		const level = CFG.classify;
		for (const n of ['AP CAPSTONE AP SEMINAR', 'HUM W HISTORY APGT', 'CALCULUS BC AP', 'DUAL CREDIT ENGLISH', 'BIOLOGY IB', 'CS DC']) expect(level(n)).toBe('ap');
		for (const n of ['SPANISH 3 H', 'HUMANITIES ENG 1 GT', 'PHYSICS PAP', 'BIO 1 H', 'CHEM PRE-AP', 'ENGLISH 2 IH', 'ALG 2 IH']) expect(level(n)).toBe('honors');
		for (const n of ['CHOIR CONCERT 2', 'ALG 2 ELEC INIT CRED', 'MR 8 GEOM']) expect(level(n)).toBe('regular');
	});

	it('adds the bonus to passing grades only', () => {
		expect(weightedPoints('CALCULUS BC AP', 91)).toBeCloseTo(4.6);
		expect(weightedPoints('SPANISH 3 H', 91)).toBeCloseTo(4.1);
		expect(weightedPoints('ENGLISH 2 IH', 100)).toBeCloseTo(4.5);
		expect(weightedPoints('CHOIR CONCERT 2', 91)).toBeCloseTo(3.6);
		expect(weightedPoints('ENGINEERING SCIENCE', 100)).toBeCloseTo(5.0);
		expect(weightedPoints('ENGINEERING SCIENCE', 96)).toBeCloseTo(4.8);
		expect(weightedPoints('DIGITAL ELECTRONICS', 100)).toBeCloseTo(5.0);
		expect(weightedPoints('CALCULUS BC AP', 70)).toBeCloseTo(3.0);
		expect(weightedPoints('CALCULUS BC AP', 65)).toBe(0);
	});
});


const c = (name: string, percent: number | null, finished?: boolean, credit = 0.5): GpaCourse =>
	({ name, percent, credit, ...(finished === undefined ? {} : { finished }) });


describe('level overrides pinned to school years', () => {
	const years = { 'DIGITAL ELECTRONICS': ['2025-2026'] };

	it('applies an unpinned override in every year', () => {
		expect(overrideApplies('ENGINEERING SCIENCE', '2019-2020', years)).toBe(true);
	});

	it('applies a pinned override only in the years it was checked for, since a course code can be reused', () => {
		expect(overrideApplies('DIGITAL ELECTRONICS', '2025-2026', years)).toBe(true);
		expect(overrideApplies('DIGITAL ELECTRONICS', '2026-2027', years)).toBe(false);
	});

	it('applies everywhere when the year is not known', () => {
		expect(overrideApplies('DIGITAL ELECTRONICS', undefined, years)).toBe(true);
	});
});
