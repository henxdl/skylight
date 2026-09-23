// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// every number in an ai summary has to trace back to the facts (or a rounding of them), else it's tossed
const NUMBER = /\d+(?:\.\d+)?/g;

export function numbersAreGrounded(text: string, facts: string): boolean {
	const allowed = new Set<number>();
	for (const m of facts.match(NUMBER) ?? []) {
		const n = Number(m);
		for (const v of [n, Math.round(n), Math.floor(n), Math.ceil(n), Math.round(n * 10) / 10]) allowed.add(v);
	}
	return (text.match(NUMBER) ?? []).every((m) => allowed.has(Number(m)));
}

// a real number can still belong to the wrong class
export function courseClaimsAreGrounded(
	text: string,
	courses: readonly { name: string; grade: number }[]
): boolean {
	const lower = text.toLowerCase();
	for (const c of courses) {
		if (!lower.includes(c.name.toLowerCase())) continue;
		const n = c.grade;
		const variants = [n, Math.round(n), Math.floor(n), Math.ceil(n), Math.round(n * 10) / 10];
		if (!variants.some((v) => text.includes(String(v)))) return false;
	}
	return true;
}

// reads the `Name: 93.2` lines back out of buildDigest output
export function parseCourseGrades(digest: string): { name: string; grade: number }[] {
	const out: { name: string; grade: number }[] = [];
	for (const line of digest.split('\n')) {
		const m = /^(.+): (-?\d+(?:\.\d+)?)$/.exec(line.trim());
		if (m?.[1] && m[2]) out.push({ name: m[1], grade: Number(m[2]) });
	}
	return out;
}
