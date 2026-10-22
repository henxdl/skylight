import { describe, expect, it } from 'vitest';
import { letter } from './color';
import { decoyHistory, decoyPct, fmtDecoy } from './decoy';

const SEEDS = Array.from({ length: 2000 }, (_, i) => `course-${i}|NW${(i % 4) + 1}|total`);
const dates = (n: number) => Array.from({ length: n }, (_, i) => ({ date: `2026-10-${String(i + 1).padStart(2, '0')}` }));

describe('decoyPct', () => {
	it('stays in 99.0..100.9 at one decimal and always reads as an A+', () => {
		for (const s of SEEDS) {
			const p = decoyPct(s);
			expect(p).toBeGreaterThanOrEqual(99);
			expect(p).toBeLessThanOrEqual(100.9);
			expect(Number(fmtDecoy(s))).toBe(p);
			expect(letter(p)).toBe('A+');
		}
	});

	it('keeps a seed on the same number', () => {
		expect(decoyPct('a|NW1|total')).toBe(decoyPct('a|NW1|total'));
	});
});

describe('decoyHistory', () => {
	it('never goes below 99, never goes down and lands exactly on the decoy total', () => {
		for (const s of SEEDS) {
			const h = decoyHistory(s, dates(1 + (s.length % 28)));
			h.forEach((p, i) => {
				expect(p.percent).toBeGreaterThanOrEqual(99);
				if (i) expect(p.percent).toBeGreaterThanOrEqual(h[i - 1]!.percent);
			});
			expect(h.at(-1)!.percent).toBe(decoyPct(s));
		}
	});

	it('goes past 100 when the total does', () => {
		const s = SEEDS.find((x) => decoyPct(x) > 100.5)!;
		expect(decoyHistory(s, dates(9)).at(-1)!.percent).toBeGreaterThan(100.5);
	});

	it('keeps the real dates and handles short lists', () => {
		expect(decoyHistory('x', [])).toEqual([]);
		expect(decoyHistory('x', dates(1))).toEqual([{ date: '2026-10-01', percent: decoyPct('x') }]);
		expect(decoyHistory('x', dates(5)).map((p) => p.date)).toEqual(dates(5).map((p) => p.date));
	});
});
