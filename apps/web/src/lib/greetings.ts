// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// no name given: ", {name}" drops and bare "{name}" becomes "there"
const ANYTIME: readonly string[] = [
	'Welcome back, {name}',
	'Hey {name}',
	'Hi {name}',
	'Hello, {name}',
	'Good to see you, {name}',
	'Nice to see you, {name}',
	'Back again, {name}',
	'Hey there, {name}',
	"What's up, {name}",
	"How's it going, {name}",
	'How are things, {name}',
	'Ready when you are, {name}',
	"Let's take a look, {name}",
	"Let's see where things stand, {name}",
	'Checking in, {name}',
	'Good timing, {name}',
	"Glad you're here, {name}",
	'Your grades, right now',
	"Here's where things stand",
	"Here's the latest",
	'Everything in one place, {name}',
	"What's new, {name}",
	'Welcome in, {name}',
	'Good to have you back, {name}'
];

const MORNING: readonly string[] = [
	'Good morning, {name}',
	'Morning, {name}',
	'Rise and shine, {name}',
	'Up and at it, {name}',
	'Early start, {name}',
	'A fresh day, {name}',
	"Morning, here's where you stand, {name}",
	'New day, {name}',
	'Off to a good start, {name}',
	'Before the first bell, {name}',
	'Checking in before class, {name}',
	'Bright and early, {name}',
	'Morning check-in, {name}',
	'Up early, {name}',
	"Good morning, let's see where things stand, {name}"
];

const AFTERNOON: readonly string[] = [
	'Good afternoon, {name}',
	'Afternoon, {name}',
	'Halfway through the day, {name}',
	"Hope the day's going well, {name}",
	'Made it past lunch, {name}',
	"How's the day been, {name}",
	'Afternoon check-in, {name}',
	'Almost time to head home, {name}',
	"School's out soon, {name}",
	'Keep going, {name}',
	'Good to see you this afternoon, {name}',
	'Between classes, {name}',
	"Good afternoon, here's where things stand, {name}"
];

const EVENING: readonly string[] = [
	'Good evening, {name}',
	'Evening, {name}',
	'Homework hours, {name}',
	'Hope the day went well, {name}',
	'Winding down, {name}',
	'How was school, {name}',
	'A calm evening, {name}',
	'Time to catch up, {name}',
	'Evening check-in, {name}',
	'Settling in, {name}',
	"Evening, here's where things stand, {name}"
];

const LATE: readonly string[] = [
	'Still up, {name}',
	'Late night, {name}',
	'Burning the midnight oil, {name}',
	'Getting some work done, {name}',
	'Good night soon, {name}',
	'One last look before bed, {name}',
	'Night owl mode, {name}',
	'Up late, {name}',
	'Quiet hours, {name}',
	'Get some sleep soon, {name}'
];

const BY_DAY: readonly (readonly string[])[] = [
	[
		'Happy Sunday, {name}',
		'Sunday reset, {name}',
		'Ready for the week, {name}',
		'A slow Sunday, {name}',
		'Sunday planning, {name}'
	],
	[
		'Happy Monday, {name}',
		'Monday again, {name}',
		'A fresh week, {name}',
		"Let's start the week right, {name}",
		'Monday morning energy, {name}'
	],
	[
		'Happy Tuesday, {name}',
		'Tuesday, {name}',
		'Second day of the week, {name}',
		'Tuesday check-in, {name}'
	],
	['Happy Wednesday, {name}', 'Midweek, {name}', 'Halfway there, {name}', 'Hump day, {name}'],
	[
		'Happy Thursday, {name}',
		'Almost Friday, {name}',
		'Thursday check-in, {name}',
		'One more day, {name}'
	],
	[
		'Happy Friday, {name}',
		"It's Friday, {name}",
		'Friday at last, {name}',
		'Almost the weekend, {name}',
		'Finish strong, {name}'
	],
	[
		'Happy Saturday, {name}',
		'Saturday, {name}',
		'Enjoy the weekend, {name}',
		'A day off, {name}',
		'Weekend check-in, {name}'
	]
];

export function greeting(name: string, at = new Date(), pick = Math.random): string {
	const h = at.getHours();
	const part = h < 5 ? LATE : h < 12 ? MORNING : h < 17 ? AFTERNOON : h < 21 ? EVENING : LATE;
	const pool = [...part, ...part, ...(BY_DAY[at.getDay()] ?? []), ...ANYTIME];
	const line = pool[Math.floor(pick() * pool.length)] ?? 'Hello';
	const first = name.trim();
	return first
		? line.replaceAll('{name}', first)
		: line.replace(/,\s*\{name\}/, '').replaceAll('{name}', 'there');
}
