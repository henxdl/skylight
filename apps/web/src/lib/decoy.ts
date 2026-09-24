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
