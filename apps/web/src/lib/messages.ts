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

// per-device count of page loads today, only used for the odd line below
const OPENS_KEY = 'skylight:opens';
let opens = 0;
function countOpen(): number {
	if (opens) return opens;
	const day = new Date().toLocaleDateString('en-CA');
	let n = 0;
	try {
		const v = JSON.parse(localStorage.getItem(OPENS_KEY) ?? 'null') as { day?: string; n?: number } | null;
		if (v?.day === day) n = v.n ?? 0;
		localStorage.setItem(OPENS_KEY, JSON.stringify({ day, n: n + 1 }));
	} catch {
		/* blocked storage, the line just doesn't show */
	}
	return (opens = n + 1);
}

// lines that only show up in the right circumstances, mixed in with the usual ones
function eggs(): string[] {
	const out: string[] = [];
	const n = countOpen();
	const now = new Date();
	if (n >= 4) out.push('Back again');
	if (n >= 8) out.push(`Load number ${n} today. Nothing has changed since the last one`);
	if (n >= 15) out.push('Refreshing harder does not raise the grade');
	if (now.getHours() < 5) out.push("It's late. The grades will keep until morning");
	if (now.getDay() === 0) out.push('Checking grades on a Sunday. Respect');
	if (now.getDay() === 5) out.push('Friday. Nearly there');
	return out;
}

export function nextStatus(current = ''): string {
	const odd = eggs().filter((m) => m !== current);
	// roughly one line in three is a special one when any apply
	if (odd.length && Math.random() < 0.34) return odd[Math.floor(Math.random() * odd.length)]!;
	const options = STATUS_MESSAGES.filter((m) => m !== current);
	return options[Math.floor(Math.random() * options.length)] ?? STATUS_MESSAGES[0]!;
}

export function rotateStatus(set: (line: string) => void, everyMs = 2600): () => void {
	// the first line of a visit is a special one when there is one, so it actually gets seen
	const odd = eggs();
	let cur = odd.length ? odd[Math.floor(Math.random() * odd.length)]! : nextStatus();
	set(cur);
	const timer = setInterval(() => {
		cur = nextStatus(cur);
		set(cur);
	}, everyMs);
	return () => clearInterval(timer);
}
