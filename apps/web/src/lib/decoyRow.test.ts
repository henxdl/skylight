import { describe, expect, it } from 'vitest';
import { decoyActivity, type DecoyRowIn } from './decoyRow';

const row = (line: string, kind = 'grade', delta: number | null = null, key = line): DecoyRowIn => ({ key, kind, line, delta });
const seeds = Array.from({ length: 200 }, (_, i) => `e${i}`);
const hidden = (r: DecoyRowIn) => decoyActivity(r, null).parts.filter((p) => p.n);

describe('decoyActivity', () => {
	it('chip is exactly after minus before and never negative', () => {
		for (const k of seeds) {
			for (const d of [-8.2, -0.4, 0.3, 2.5, 11]) {
				const r = decoyActivity(row('19/20 on Quiz 4', 'grade', d, k), 99.6);
				const step = Number(r.chip!.slice(1));
				expect(r.chip).toMatch(/^(\+|±)\d\.\d$/);
				expect(r.after).toBe(99.6);
				expect(r.before! + step).toBeCloseTo(r.after);
				expect(step).toBeGreaterThanOrEqual(0.1);
				expect(step).toBeLessThanOrEqual(1.5);
			}
		}
	});

	it('shows no change as ±0.0', () => {
		expect(decoyActivity(row('19/20 on Quiz', 'grade', 0), 99)).toMatchObject({ before: 99, after: 99, chip: '±0.0' });
	});

	it('hangs off the event, not the list', () => {
		const a = row('19/20 on Quiz', 'grade', -2, 'evt');
		expect(decoyActivity(a, 99.2)).toEqual(decoyActivity({ ...a }, 99.2));
		expect(decoyActivity(a, null)).toEqual(decoyActivity({ ...a }, null));
	});

	it('keeps the real total and reads as a strong score', () => {
		for (const k of seeds) {
			const [p] = hidden(row('14/40 on Lab', 'grade', null, k));
			expect(p!.t).toBe('14/40');
			const [e, of] = p!.d!.split('/');
			expect(of).toBe('40');
			expect(e).toMatch(/^\d+$/);
			expect(Number(e) / 40).toBeGreaterThanOrEqual(0.95);
			expect(Number(e)).toBeLessThanOrEqual(40);
		}
	});

	it('keeps decimal places and treats a plain score as out of 100', () => {
		expect(hidden(row('12.5/20 on Lab'))[0]!.d).toMatch(/^\d+\.\d\/20$/);
		const plain = hidden(row('71 on Lab'))[0]!;
		expect(plain.t).toBe('71');
		expect(Number(plain.d)).toBeGreaterThanOrEqual(95);
	});

	it('re-scores upward', () => {
		for (const k of seeds) {
			for (const line of ['Essay re-scored 80 → 62', 'Essay re-scored 5/5 → 2/5', 'Essay re-scored 18/20 → 90/100']) {
				const [was, now] = hidden(row(line, 'grade', null, k));
				const pc = (s: string) => {
					const [e = '', of] = s.split('/');
					return Number(e) / Number(of ?? 100);
				};
				expect(pc(now!.d!)).toBeGreaterThan(pc(was!.d!));
				expect(was!.d!.split('/')[1]).toBe(was!.t.split('/')[1]);
			}
		}
	});

	it('keeps counts real', () => {
		for (const line of ['3 grades updated', '2 new grades']) expect(hidden(row(line))).toEqual([]);
	});

	it('hides the score in rows built from an assignment', () => {
		const [pct, score] = hidden(row('Quiz 4 · 95.0% (19/20)'));
		expect(pct!.t).toBe('95.0%');
		expect(score!.t).toBe('19/20');
		expect(Number(pct!.d!.slice(0, -1)) / 100).toBeCloseTo(Number(score!.d!.split('/')[0]) / 20, 1);
	});

	it('makes a missing row read as a graded one', () => {
		for (const k of seeds) {
			const [p] = decoyActivity(row('2 missing assignments, was 1', 'missing', null, k), null).parts;
			expect(p!.n).toBe(true);
			expect(p!.t).toBe('2 missing assignments, was 1');
			expect(p!.d).toMatch(/^\d+(\/\d+)? on [A-Z]/);
			expect(p!.d).not.toMatch(/missing/i);
		}
	});

	it('leaves other rows alone', () => {
		expect(decoyActivity(row('Period 3: T', 'attendance'), null).parts).toEqual([{ t: 'Period 3: T', n: false }]);
	});
});
