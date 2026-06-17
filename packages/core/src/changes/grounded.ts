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
