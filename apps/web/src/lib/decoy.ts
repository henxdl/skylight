// fake grades shown while incognito, seeded so a row keeps its number across renders

const hash = (s: string): number => {
	let h = 2166136261;
	for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
	return h >>> 0;
};

export function decoyPct(seed: string): number {
	return 99 + (hash(seed) % 20) / 10;
}

export const fmtDecoy = (seed: string): string => decoyPct(seed).toFixed(1);

export function decoyHistory<T extends { date: string }>(seed: string, pts: readonly T[]): { date: string; percent: number }[] {
	const end = decoyPct(seed);
	const start = 99 + (end - 99) * ((hash(`${seed}|start`) % 40) / 100);
	const steps = pts.map((_, i) => (i ? hash(`${seed}|${i}`) % 8 : 0));
	const tot = steps.reduce((a, b) => a + b, 0);
	let sum = 0;
	return pts.map((p, i) => {
		sum += steps[i]!;
		const percent = i === pts.length - 1 ? end : Math.min(end, start + (end - start) * (tot ? sum / tot : 0));
		return { date: p.date, percent };
	});
}
