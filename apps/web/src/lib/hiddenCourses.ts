// course ids the user removed from view, a device default like phoneGrade.ts
const KEY = 'skylight:hidden-courses';
const MAX_IDS = 100;
const MAX_ID_LEN = 100;

export const isHiddenCourses = (v: unknown): v is string[] =>
	Array.isArray(v) && v.length <= MAX_IDS && v.every((x) => typeof x === 'string' && x.length <= MAX_ID_LEN);

export function readHiddenCourses(): string[] {
	try {
		const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
		return isHiddenCourses(v) ? v : [];
	} catch {
		return [];
	}
}

export function writeHiddenCourses(ids: readonly string[]): void {
	try {
		if (!ids.length) localStorage.removeItem(KEY);
		else localStorage.setItem(KEY, JSON.stringify(ids));
	} catch {
		// storage may be blocked; the list stays in memory for this page load
	}
}
