// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
export const STATUS_MESSAGES: readonly string[] = [
	'Reading the gradebook',
	'Waiting on Skyward',
	'Counting points',
	'Weighing the categories',
	'Averaging the nine weeks',
	'Checking for new scores',
	'Looking for missing work',
	'Comparing with the last sync',
	'Working out what changed',
	'Reading attendance',
	'Lining up the semester columns',
	'Re-reading the exam column',
	'Recomputing the GPA',
	'Sorting by due date',
	'Rounding to one decimal',
	'Checking the class periods',
	'Doing the arithmetic',
	'Nearly there'
];

const OPENS_KEY = 'skylight:opens';
export const RECENT_MS = 3_600_000;
const MAX_STAMPS = 100;
// a normal day is a few spread-out checks, this is hammering refresh
export const BURST_MS = 60_000;
const BURST_N = 3;
let opens = 0;
let stamps: number[] = [];
function countOpen(): number {
	if (opens) return opens;
	const day = new Date().toLocaleDateString('en-CA');
	const t = Date.now();
	let n = 0;
	stamps = [t];
	try {
		const v = JSON.parse(localStorage.getItem(OPENS_KEY) ?? 'null') as { day?: string; n?: number; at?: number[] } | null;
		if (v?.day === day) n = v.n ?? 0;
		stamps = [...(v?.at ?? []).filter((x) => t - x < RECENT_MS), t].slice(-MAX_STAMPS);
		localStorage.setItem(OPENS_KEY, JSON.stringify({ day, n: n + 1, at: stamps }));
	} catch {
		/* blocked storage, the line just doesn't show */
	}
	return (opens = n + 1);
}

export function recentOpens(windowMs: number): number {
	countOpen();
	const t = Date.now();
	return stamps.filter((x) => t - x < windowMs).length;
}

export const isBurst = (): boolean => recentOpens(BURST_MS) >= BURST_N;

export function prevOpen(): number | null {
	countOpen();
	return stamps.at(-2) ?? null;
}

function burstLines(): string[] {
	const n = recentOpens(BURST_MS);
	if (n < BURST_N) return [];
	return [`${n} loads in a minute`, 'Back already', 'Checking again so soon', 'Chill on the refreshing', 'Teachers grade slower than this'];
}

// lines that only show up in the right circumstances, mixed in with the usual ones
function eggs(): string[] {
	const out = burstLines();
	const n = countOpen();
	const now = new Date();
	if (n >= 4) out.push('Back again');
	if (n >= 8) out.push(`Load number ${n} today`);
	if (n >= 15) out.push('Refreshing harder does not raise the grade');
	if (now.getHours() < 5) out.push("It's late. The grades will keep until morning");
	if (now.getDay() === 0) out.push('Checking grades on a Sunday. Respect');
	if (now.getDay() === 5) out.push('Friday. Nearly there');
	return out;
}

export function nextStatus(current = ''): string {
	const odd = eggs().filter((m) => m !== current);
	if (odd.length && Math.random() < (isBurst() ? 0.5 : 0.34)) return odd[Math.floor(Math.random() * odd.length)]!;
	const options = STATUS_MESSAGES.filter((m) => m !== current);
	return options[Math.floor(Math.random() * options.length)] ?? STATUS_MESSAGES[0]!;
}

export function rotateStatus(set: (line: string) => void, everyMs = 2600): () => void {
	// the first line of a visit is a special one when there is one, so it actually gets seen
	const hot = burstLines();
	const odd = hot.length ? hot : eggs();
	let cur = odd.length ? odd[Math.floor(Math.random() * odd.length)]! : nextStatus();
	set(cur);
	const timer = setInterval(() => {
		cur = nextStatus(cur);
		set(cur);
	}, everyMs);
	return () => clearInterval(timer);
}
