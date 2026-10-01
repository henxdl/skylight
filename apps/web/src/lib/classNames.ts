// colloquial names for courses ("Calculus BC AP" is calc), from classNames.json, exact matches win over contains, then file order
import table from './classNames.json';

interface Entry {
	match: 'contains' | 'exact';
	text: string;
	name: string;
}

const NAMES = table.names as Entry[];

// null when nothing matches, callers skip the class-aware greeting for those
export function colloquial(course: string): string | null {
	const c = course.trim().toLowerCase();
	if (!c) return null;
	return (NAMES.find((e) => e.match === 'exact' && c === e.text) ?? NAMES.find((e) => e.match === 'contains' && c.includes(e.text)))?.name ?? null;
}
