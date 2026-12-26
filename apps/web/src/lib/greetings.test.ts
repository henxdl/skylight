import { describe, expect, it } from 'vitest';
import { greeting } from './greetings';

const all = (name: string, ...rest: [Parameters<typeof greeting>[3]?, Parameters<typeof greeting>[4]?, Parameters<typeof greeting>[5]?]): string[] => {
	const out = new Set<string>();
	for (let i = 0; i < 4000; i++) out.add(greeting(name, new Date(2026, 9, 28, 10), () => i / 4000, ...rest));
	return [...out];
};
const share = (name: string, ctx: Parameters<typeof greeting>[5], test: (s: string) => boolean): number => {
	let n = 0;
	for (let i = 0; i < 4000; i++) if (test(greeting(name, new Date(2026, 9, 28, 10), () => i / 4000, null, [], ctx))) n++;
	return n / 4000;
};

describe('greeting', () => {
	it('says back again with no name, drops the morning check-in', () => {
		const lines = all('Sam');
		expect(lines).toContain('Back again?');
		expect(lines).not.toContain('Morning check-in');
	});

	it('uses the name in a few lines only and leaks no braces', () => {
		const lines = all('Sam', null, ['Calculus BC AP'], { opens: 4, still: true });
		const named = lines.filter((l) => l.includes('Sam'));
		expect(named).toContain('Welcome back, Sam');
		expect(named).toContain('Good morning, Sam');
		expect(named.length / lines.length).toBeLessThan(1 / 6);
		expect(lines.some((l) => /[{}]/.test(l))).toBe(false);
	});

	it('keeps between classes out of normal time', () => {
		expect(all('Sam')).not.toContain('Between classes');
		const pm = new Set<string>();
		for (let i = 0; i < 4000; i++) pm.add(greeting('Sam', new Date(2026, 9, 28, 13), () => i / 4000));
		expect(pm.has('Between classes')).toBe(false);
	});

	it('leans on passing lines with the next class in them', () => {
		const lines = all('Sam', null, [], { passing: 'Calculus BC AP' });
		expect(lines).toContain('Between classes');
		expect(lines).toContain('Off to calc');
		expect(lines).toContain('Calc is next');
		expect(share('Sam', { passing: 'Calculus BC AP' }, (s) => /Between|Walk|Passing|bells|move|calc/i.test(s))).toBeGreaterThan(0.5);
	});

	it('skips {class} passing lines when the next class has no colloquial name', () => {
		const lines = all('Sam', null, [], { passing: 'Zzz Unknown' });
		expect(lines).toContain('Walk and scroll?');
		expect(lines.some((l) => l.includes('{class}') || l.startsWith('Off to class'))).toBe(false);
	});

	it('drops the name cleanly from the new lines', () => {
		const lines = all('', null, [], { passing: 'Zzz Unknown', opens: 3 });
		expect(lines).toContain('Walk and scroll?');
		expect(lines).toContain('Third time in a minute');
		expect(lines).toContain('Chill on the refreshing');
		expect(lines.some((l) => l.includes('{name}') || l.includes(' ,'))).toBe(false);
	});

	it('only says nothing changed when told so', () => {
		const said = /Nothing new|same grades|hasn't moved/;
		expect(all('Sam', null, [], { opens: 4 }).some((l) => said.test(l))).toBe(false);
		expect(all('Sam', null, [], { opens: 4, still: true }).some((l) => said.test(l))).toBe(true);
	});

	const cls = (left: number, gone: number, frac: number, course = 'Calculus BC AP') => ({ course, first: false, last: false, left, gone, frac });

	it('picks progress lines by how far through class it is', () => {
		expect(all('Sam', cls(45, 2, 0.04))).toContain('Class just started');
		expect(all('Sam', cls(24, 24, 0.5))).toContain('Halfway through calc');
		expect(all('Sam', cls(18, 30, 0.62))).toContain('The downhill half of calc');
		expect(all('Sam', cls(14, 34, 0.71))).not.toContain('Half of calc down');
		expect(all('Sam', cls(6, 42, 0.88))).toContain('6 minutes left');
		const end = all('Sam', cls(2, 46, 0.96));
		expect(end).toContain('Any second now');
		expect(end).not.toContain('2 minutes left');
	});

	it('keeps the no-{class} progress lines for a course with no colloquial name', () => {
		const lines = all('Sam', cls(18, 30, 0.62, 'Zzz Unknown'));
		expect(lines).toContain('More behind you than ahead');
		expect(lines.some((l) => l.includes('downhill'))).toBe(false);
	});

	it('does not double up the last period line', () => {
		const c = { ...cls(6, 42, 0.88), last: true };
		const say = 'Almost out of calc';
		const count = (ctx: Parameters<typeof greeting>[5]) => {
			let n = 0;
			for (let i = 0; i < 4000; i++) if (greeting('Sam', new Date(2026, 9, 28, 10), () => i / 4000, c, [], ctx) === say) n++;
			return n;
		};
		const off = { ...c, last: false };
		let plain = 0;
		for (let i = 0; i < 4000; i++) if (greeting('Sam', new Date(2026, 9, 28, 10), () => i / 4000, off) === say) plain++;
		expect(Math.abs(count({}) - plain)).toBeLessThan(plain * 0.25);
	});

	it('counts a {left} line down live and drops it when the class ends', () => {
		const pick = () => {
			for (let i = 0; i < 4000; i++) if (greeting('Sam', new Date(2026, 9, 28, 10), () => i / 4000, cls(6, 42, 0.88)) === '6 minutes left') return i / 4000;
			throw new Error('line not in pool');
		};
		const p = pick();
		const at = (left: number | null) => greeting('Sam', new Date(2026, 9, 28, 10), () => p, cls(6, 42, 0.88), [], { left });
		expect(at(3)).toBe('3 minutes left');
		expect(at(1)).toBe('1 minute left');
		expect(at(null)).not.toMatch(/minute|\{left\}/);
	});

	it('counts past the ordinals', () => {
		expect(all('Sam', null, [], { opens: 9 })).toContain('9 opens in a minute');
	});

	it('tells a refresher to chill only during a burst', () => {
		expect(all('Sam', null, [], { opens: 3 })).toContain('Chill on the refreshing');
		expect(all('Sam')).not.toContain('Chill on the refreshing');
	});
});
