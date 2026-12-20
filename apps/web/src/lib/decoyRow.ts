// one incognito decoy per activity row, shaped like the real one
import { decoyPct } from './decoy';

export interface DecoyRowIn {
	key: string;
	kind: string;
	line: string;
	delta: number | null;
}

export interface DecoyPart {
	t: string;
	n: boolean;
	d?: string;
}

export interface DecoyRow {
	parts: DecoyPart[];
	before: number | null;
	after: number;
	chip: string | null;
}

const MIN_STEP = 0.1;
const MAX_STEP = 1.5;
const FULL_MARKS = 0.3;
const MISSING_AS: readonly string[] = ['Homework', 'Classwork', 'Quiz', 'Daily grade', 'Warm-up'];
const OUT_OF: readonly number[] = [10, 20, 50, 100];

const SCORE = String.raw`\d+(?:\.\d+)?(?:/\d+(?:\.\d+)?)?`;
const ON = new RegExp(`^(${SCORE})( on .*)$`, 's');
const RESCORED = new RegExp(`^(.* re-scored )(${SCORE})( → )(${SCORE})$`, 's');
const LISTED = new RegExp(String.raw`^(.* · )(\d+(?:\.\d+)?%)( \()(${SCORE})(\))$`, 's');

const unit = (seed: string): number => (decoyPct(seed) - 99) / 1.9;
const dpOf = (s: string): number => s.split('.')[1]?.length ?? 0;
const round1 = (n: number): number => Math.round(n * 10) / 10;

const ratioOf = (seed: string): number => (unit(`${seed}:full`) < FULL_MARKS ? 1 : 0.95 + 0.05 * unit(`${seed}:ratio`));

function strong(real: string, seed: string): { text: string; ratio: number } {
	const [num = '', den] = real.split('/');
	const ratio = ratioOf(seed);
	const dp = dpOf(num);
	const earned = (ratio * (den == null ? 100 : Number(den))).toFixed(dp);
	return { text: den == null ? earned : `${earned}/${den}`, ratio };
}

function lower(real: string, ratio: number, was: string, seed: string): string {
	const [num = '', den] = real.split('/');
	const dp = dpOf(num);
	const of = den == null ? 100 : Number(den);
	const pow = 10 ** dp;
	let earned = Math.floor(of * (ratio - 0.03 - 0.07 * unit(`${seed}:old`)) * pow) / pow;
	const [top = '0', topOf] = was.split('/');
	if (Number(topOf ?? 100) === of && earned >= Number(top)) earned = Number(top) - 1 / pow;
	const text = Math.max(0, earned).toFixed(dp);
	return den == null ? text : `${text}/${den}`;
}

function missingAs(key: string): string {
	const den = OUT_OF[Math.floor(unit(`${key}:of`) * (OUT_OF.length - 0.01))]!;
	const name = MISSING_AS[Math.floor(unit(`${key}:name`) * (MISSING_AS.length - 0.01))]!;
	const earned = Math.round(ratioOf(key) * den);
	return `${den === 100 ? earned : `${earned}/${den}`} on ${name}`;
}

function partsOf(r: DecoyRowIn): DecoyPart[] {
	const plain: DecoyPart[] = [{ t: r.line, n: false }];
	if (r.kind === 'missing') return [{ t: r.line, n: true, d: missingAs(r.key) }];
	if (r.kind !== 'grade' && r.kind !== 'exam') return plain;
	const on = ON.exec(r.line);
	if (on) return [{ t: on[1]!, n: true, d: strong(on[1]!, r.key).text }, { t: on[2]!, n: false }];
	const re = RESCORED.exec(r.line);
	if (re) {
		const now = strong(re[4]!, r.key);
		return [
			{ t: re[1]!, n: false },
			{ t: re[2]!, n: true, d: lower(re[2]!, now.ratio, now.text, r.key) },
			{ t: re[3]!, n: false },
			{ t: re[4]!, n: true, d: now.text }
		];
	}
	const ls = LISTED.exec(r.line);
	if (ls) {
		const s = strong(ls[4]!, r.key);
		const pct = `${(s.ratio * 100).toFixed(dpOf(ls[2]!.slice(0, -1)))}%`;
		return [{ t: ls[1]!, n: false }, { t: ls[2]!, n: true, d: pct }, { t: ls[3]!, n: false }, { t: ls[4]!, n: true, d: s.text }, { t: ls[5]!, n: false }];
	}
	return plain;
}

export function decoyActivity(r: DecoyRowIn, overall: number | null): DecoyRow {
	const after = round1(overall ?? decoyPct(r.key));
	const parts = partsOf(r);
	if (r.delta == null) return { parts, before: null, after, chip: null };
	const size = Math.abs(r.delta) * (0.5 + 0.5 * unit(`${r.key}:step`));
	// a's don't drop, so the direction of the real change never shows
	const step = Math.abs(r.delta) < 0.05 ? 0 : Math.min(MAX_STEP, Math.max(MIN_STEP, round1(size)));
	return { parts, before: round1(after - step), after, chip: step ? `+${step.toFixed(1)}` : '±0.0' };
}
