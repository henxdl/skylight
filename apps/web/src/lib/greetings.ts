// no name given: ", {name}" drops and bare "{name}" becomes "there"
const ANYTIME: readonly string[] = [
	'Welcome back, {name}',
	'Hey {name}',
	'Hi {name}',
	'Hello, {name}',
	'Good to see you, {name}',
	'Nice to see you, {name}',
];

const MORNING: readonly string[] = [
	'Good morning, {name}',
	'Morning, {name}',
	'Rise and shine, {name}',
];

const AFTERNOON: readonly string[] = [
	'Good afternoon, {name}',
	'Afternoon, {name}',
	'Halfway through the day, {name}',
];

const EVENING: readonly string[] = [
	'Good evening, {name}',
	'Evening, {name}',
	'Homework hours, {name}',
];

const LATE: readonly string[] = [
	'Still up, {name}',
	'Late night, {name}',
	'Burning the midnight oil, {name}',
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
