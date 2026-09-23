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

export function nextStatus(current = ''): string {
	const options = STATUS_MESSAGES.filter((m) => m !== current);
	return options[Math.floor(Math.random() * options.length)] ?? STATUS_MESSAGES[0]!;
}

export function rotateStatus(set: (line: string) => void, everyMs = 2600): () => void {
	let cur = nextStatus();
	set(cur);
	const timer = setInterval(() => {
		cur = nextStatus(cur);
		set(cur);
	}, everyMs);
	return () => clearInterval(timer);
}
