// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// facts and checks for the ai overview, so the model never has to work out a direction itself
const NUM = String.raw`(\d+(?:\.\d+)?)`;
const GRADE_MOVE = new RegExp(String.raw`Class grade ${NUM}% → ${NUM}%(?: \([^)]*\))?`, 'g');
const LETTER_MOVE = /Letter grade ([A-F][+-]?) → ([A-F][+-]?)/g;
const RESCORE = new RegExp(String.raw`re-scored ([\d./]+) → ([\d./]+)`, 'g');

const UP = /\b(improv\w*|rose|risen|rising|rise|up|increas\w*|climb\w*|gain\w*|rais\w*|boost\w*|higher|better)\b/i;
const DOWN = /\b(drop\w*|fell|fall\w*|declin\w*|down|decreas\w*|slip\w*|lower\w*|dip\w*|worse|lost|loss)\b/i;
const THIRD_PERSON = /\b(the student|this student|student's|the user|their|they|he|she)\b/i;

// spells out up/down and the size for every "a → b" in the change lines
export function withDirections(digest: string): string {
	return digest
		.replace(GRADE_MOVE, (_m, a: string, b: string) => {
			const d = Number(b) - Number(a);
			if (Math.abs(d) < 0.005) return `class grade stayed at ${a}%`;
			return `class grade went ${d > 0 ? 'UP' : 'DOWN'} from ${a}% to ${b}% (${d > 0 ? 'up' : 'down'} ${Math.abs(d).toFixed(1)} points)`;
		})
		.replace(LETTER_MOVE, (_m, a: string, b: string) => `letter grade changed from ${a} to ${b}`)
		.replace(RESCORE, (_m, a: string, b: string) => `re-scored from ${a} to ${b}`);
}

// pulls { name, delta } for each change line that carries a class grade move
function moves(digest: string): { name: string; delta: number }[] {
	const out: { name: string; delta: number }[] = [];
	for (const line of digest.split('\n')) {
		const m = new RegExp(String.raw`^(.+?): .*?Class grade ${NUM}% → ${NUM}%`).exec(line.trim());
		if (m?.[1] && m[2] && m[3]) out.push({ name: m[1], delta: Number(m[3]) - Number(m[2]) });
	}
	return out;
}

// the model gets direction wrong: reject "improved" for a drop and vice versa, wrong overall letter, or third person
export function overviewIsConsistent(text: string, digest: string): boolean {
	if (THIRD_PERSON.test(text)) return false;
	const lower = text.toLowerCase();
	const up = UP.test(text);
	const down = DOWN.test(text);
	const named = moves(digest).filter((c) => lower.includes(c.name.toLowerCase()));
	// claims a rise while every class it names fell (or the reverse)
	if (named.length > 0) {
		if (up && !down && named.every((c) => c.delta < 0)) return false;
		if (down && !up && named.every((c) => c.delta > 0)) return false;
	}
	const overall = /^Overall average: .*\(([A-F])[+-]?\)/m.exec(digest)?.[1];
	if (overall && /\boverall\b/i.test(text)) {
		for (const m of text.matchAll(/\b(?:an?|grade of|grade is|at) ([A-F])[+-]?(?![\w'])/g))
			if (m[1] !== overall) return false;
	}
	return true;
}
