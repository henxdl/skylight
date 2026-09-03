// which gpa figure the mobile home tile leads with, a device default like landing.ts
const KEY = 'skylight:default-gpa';

export const DEFAULT_GPAS = [
	{ id: 'ranked', label: 'Ranked' },
	{ id: 'cumulative', label: 'Cumulative' },
	{ id: 'unweighted', label: 'Unweighted' }
] as const;

export type DefaultGpa = (typeof DEFAULT_GPAS)[number]['id'];

export const isDefaultGpa = (v: unknown): v is DefaultGpa => DEFAULT_GPAS.some((g) => g.id === v);

export function readDefaultGpa(): DefaultGpa {
	try {
		const v = localStorage.getItem(KEY);
		return isDefaultGpa(v) ? v : 'cumulative';
	} catch {
		return 'cumulative';
	}
}

export function writeDefaultGpa(id: DefaultGpa): void {
	try {
		if (id === 'cumulative') localStorage.removeItem(KEY);
		else localStorage.setItem(KEY, id);
	} catch {
		// storage may be blocked; the choice stays in memory for this page load
	}
}
