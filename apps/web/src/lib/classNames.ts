// colloquial names for courses ("Calculus BC AP" is calc), from classNames.json, exact matches win over contains, then file order
import table from './classNames.json';

interface Entry {
	match: 'contains' | 'exact';
	text: string;
	name: string;
	// only on contains entries that turn up as part of a longer word ("calculus" in "precalculus"), without it the text has to be its own word
	partOfWord?: boolean;
}

const NAMES = table.names as Entry[];

// own word means surrounded by spaces or the ends of the string, so "pe" matches "the pe and" but not "ape"
const hasWord = (c: string, text: string): boolean => ` ${c} `.includes(` ${text} `);

// null when nothing matches, callers skip the class-aware greeting for those
export function colloquial(course: string): string | null {
	const c = course.trim().toLowerCase().replace(/\s+/g, ' ');
	if (!c) return null;
	const hit =
		NAMES.find((e) => e.match === 'exact' && c === e.text) ??
		NAMES.find((e) => e.match === 'contains' && (e.partOfWord ? c.includes(e.text) : hasWord(c, e.text)));
	return hit?.name ?? null;
}
