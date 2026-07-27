// no name given: ", {name}" drops and bare "{name}" becomes "there"
const ANYTIME: readonly string[] = [
	'Welcome back, {name}',
	'Hey {name}',
	'Hi {name}',
	'Hello, {name}',
	'Good to see you, {name}',
	'Nice to see you, {name}',
	'Look who it is, {name}',
	'Back again, {name}',
	'Ready when you are, {name}',
	'Here you are, {name}',
	'What are we looking at today, {name}',
	'How are things, {name}',
	'How is it going, {name}',
	"What's up, {name}",
	'Hey there, {name}',
	'Nice timing, {name}',
	'Glad you stopped by, {name}',
	'Let us see how it looks, {name}',
	'Let us take a look, {name}',
	'Time for a check-in, {name}',
	'Your grades, as of right now',
	'Here is where things stand',
	'Here is the latest',
	'Everything in one place, {name}'
];

const MORNING: readonly string[] = [
	'Good morning, {name}',
	'Morning, {name}',
	'Rise and shine, {name}',
	'Up and at it, {name}',
	'Early start, {name}',
	'Good morning. Coffee first, {name}',
	'A fresh day, {name}',
	'Morning. Here is where you stand, {name}',
	'Hope you slept well, {name}',
	'New day, {name}',
	'Off to a good start, {name}',
	'Before the first bell, {name}',
	'Checking in before class, {name}',
	'Bright and early, {name}',
	'Happy morning, {name}'
];

const AFTERNOON: readonly string[] = [
	'Good afternoon, {name}',
	'Afternoon, {name}',
	'Halfway through the day, {name}',
	'Hope the day is going well, {name}',
	'Made it past lunch, {name}',
	'How has the day been, {name}',
	'Afternoon check-in, {name}',
	'Almost time to head home, {name}',
	'School is out soon, {name}',
	'Keep going, {name}',
	'Good to see you this afternoon, {name}',
	'Between classes, {name}',
	'Nice afternoon for it, {name}'
];

const EVENING: readonly string[] = [
	'Good evening, {name}',
	'Evening, {name}',
	'Homework hours, {name}',
	'Hope the day was kind, {name}',
	'Winding down, {name}',
	'You made it through the day, {name}',
	'How was school, {name}',
	'A calm evening, {name}',
	'Time to catch up, {name}',
	'Evening check-in, {name}',
	'Settling in, {name}'
];

const LATE: readonly string[] = [
	'Still up, {name}',
	'Late night, {name}',
	'Burning the midnight oil, {name}',
	'Getting some work done, {name}',
	'Good night soon, {name}',
	'One last look before bed, {name}',
	'Night owl mode, {name}',
	'Rest is part of studying, {name}',
	'Quiet hours, {name}',
	'Get some sleep soon, {name}'
];

const BY_DAY: readonly (readonly string[])[] = [
	['Happy Sunday, {name}', 'Sunday reset, {name}', 'Ready for the week, {name}', 'A slow Sunday, {name}', 'Sunday planning, {name}'],
	['Happy Monday, {name}', 'Monday again, {name}', 'A fresh week, {name}', 'Let us start the week right, {name}', 'Monday morning energy, {name}'],
	['Happy Tuesday, {name}', 'Tuesday, {name}', 'Second day of the week, {name}', 'Tuesday check-in, {name}'],
	['Happy Wednesday, {name}', 'Midweek, {name}', 'Halfway there, {name}', 'Hump day, {name}'],
	['Happy Thursday, {name}', 'Almost Friday, {name}', 'Thursday check-in, {name}', 'One more day, {name}'],
	['Happy Friday, {name}', 'It is Friday, {name}', 'Friday at last, {name}', 'Almost the weekend, {name}', 'Finish strong, {name}'],
	['Happy Saturday, {name}', 'Saturday, {name}', 'Enjoy the weekend, {name}', 'A day off, {name}', 'Weekend check-in, {name}']
];

export function greeting(name: string, at = new Date(), pick = Math.random): string {
	const h = at.getHours();
	const part = h < 5 ? LATE : h < 12 ? MORNING : h < 17 ? AFTERNOON : h < 21 ? EVENING : LATE;
	const pool = [...part, ...part, ...(BY_DAY[at.getDay()] ?? []), ...ANYTIME];
	const line = pool[Math.floor(pick() * pool.length)] ?? 'Hello';
	const first = name.trim();
	return first ? line.replaceAll('{name}', first) : line.replace(/,\s*\{name\}/, '').replaceAll('{name}', 'there');
}
