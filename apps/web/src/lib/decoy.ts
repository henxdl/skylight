// fake grades shown while incognito, seeded so a row keeps its number across renders

const hash = (s: string): number => {
	let h = 2166136261;
	for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
	return h >>> 0;
};

// 92.0 to 99.9, one decimal, always a plausible a
export function decoyPct(seed: string): number {
	return 92 + (hash(seed) % 80) / 10;
}

export const fmtDecoy = (seed: string): string => decoyPct(seed).toFixed(1);

// fake chart line on the real dates, wanders a little and settles on decoyPct(seed) so it matches the decoy total
export function decoyHistory<T extends { date: string }>(seed: string, pts: readonly T[]): { date: string; percent: number }[] {
	const end = decoyPct(seed);
	const n = Math.max(pts.length - 1, 1);
	return pts.map((p, i) => ({
		date: p.date,
		percent: Math.min(100, end + ((hash(`${seed}|${i}`) % 80) / 10 - 4) * (1 - i / n))
	}));
}
