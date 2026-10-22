import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const NOW = Date.parse('2026-10-28T15:00:00Z');
const SEC = 1000;
const MIN = 60_000;

async function load(stored: unknown) {
	const box = new Map<string, string>();
	if (stored) box.set('skylight:opens', JSON.stringify(stored));
	vi.stubGlobal('localStorage', {
		getItem: (k: string) => box.get(k) ?? null,
		setItem: (k: string, v: string) => box.set(k, v)
	});
	vi.resetModules();
	return { m: await import('./messages'), box };
}

describe('recentOpens', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(NOW);
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it('counts this load once, however often it is asked', async () => {
		const { m, box } = await load(null);
		expect(m.recentOpens(600_000)).toBe(1);
		expect(m.recentOpens(600_000)).toBe(1);
		expect(JSON.parse(box.get('skylight:opens')!).n).toBe(1);
	});

	it('keeps stamps across the day rollover, drops ones past an hour, reads old stored data', async () => {
		const { m } = await load({ day: '2020-01-01', n: 9, at: [NOW - 90 * MIN, NOW - 20 * MIN, NOW - 2 * MIN] });
		expect(m.recentOpens(600_000)).toBe(2);
		expect(m.recentOpens(m.RECENT_MS)).toBe(3);
		expect(m.prevOpen()).toBe(NOW - 2 * MIN);
		expect((await load({ day: '2020-01-01', n: 2 })).m.recentOpens(600_000)).toBe(1);
	});

	it('is a burst at 3 in a minute, not when spread out', async () => {
		expect((await load({ at: [NOW - 20 * SEC] })).m.isBurst()).toBe(false);
		expect((await load({ at: [NOW - 9 * MIN, NOW - 2 * MIN] })).m.isBurst()).toBe(false);
		expect((await load({ at: [NOW - 40 * SEC, NOW - 20 * SEC] })).m.isBurst()).toBe(true);
	});

	it('shows a burst line first', async () => {
		const { m } = await load({ at: [NOW - 40 * SEC, NOW - 20 * SEC] });
		let line = '';
		m.rotateStatus((l) => (line = l))();
		expect(['3 loads in a minute', 'Back already', 'Checking again so soon', 'Chill on the refreshing', 'Teachers grade slower than this']).toContain(line);
	});
});
