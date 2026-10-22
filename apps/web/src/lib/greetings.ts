// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { colloquial } from './classNames';

// no name given: ", {name}" and a {name} right before the ? drop, any other bare "{name}" becomes "there"
const ANYTIME: readonly string[] = [
	'Welcome back, {name}',
	'Hey {name}',
	'Hi {name}',
	'Hello, {name}',
	'Good to see you, {name}',
	'Nice to see you, {name}',
	'Back again?',
	'Hey there, {name}',
	"What's up, {name}?",
	"How's it going, {name}?",
	'How are things, {name}?',
	'Ready when you are, {name}',
	"Let's take a look, {name}",
	"Let's see where things stand, {name}",
	'Checking in, {name}',
	'Good timing, {name}',
	"Glad you're here, {name}",
	'Your grades, right now.',
	"Here's where things stand",
	"Here's the latest",
	'Everything in one place, {name}',
	"What's new, {name}?",
	'Welcome in, {name}',
	'Good to have you back, {name}'
];

const MORNING: readonly string[] = [
	'Good morning, {name}',
	'Morning, {name}',
	'A fresh day, {name}',
	"Morning, here's where you stand, {name}",
	'New day, {name}',
	'Off to a good start, {name}',
	"Good morning, let's see where things stand"
];

// before 9, "up early" at 11am reads wrong
const EARLY: readonly string[] = [
	'Rise and shine, {name}',
	'Up and at it, {name}',
	'Early start, {name}',
	'Before the first bell, {name}',
	'Checking in before class, {name}',
	'Bright and early, {name}',
	'Up early, {name}?'
];

const AFTERNOON: readonly string[] = [
	'Good afternoon, {name}',
	'Afternoon, {name}',
	'Halfway through the day, {name}',
	"Hope the day's going well, {name}",
	'Made it past lunch, {name}',
	"How's the day been, {name}?",
	'Afternoon check-in, {name}',
	'Keep going, {name}',
	'Good to see you this afternoon, {name}',
	"Good afternoon, here's where things stand, {name}"
];

// 2 to 5pm, the end of the school day
const LATE_AFTERNOON: readonly string[] = ['Almost time to head home, {name}', "School's out soon, {name}"];

const EVENING: readonly string[] = [
	'Good evening, {name}',
	'Evening, {name}',
	'Hope the day went well, {name}',
	'Winding down, {name}',
	'How was school, {name}?',
	'A calm evening, {name}',
	'Time to catch up, {name}',
	'Evening check-in, {name}',
	'Settling in, {name}',
	"Evening, here's where things stand, {name}"
];

const LATE: readonly string[] = [
	'Still up, {name}?',
	'Late night, {name}?',
	'Burning the midnight oil, {name}?',
	'Getting some work done, {name}?',
	'Good night soon, {name}',
	'One last look before bed, {name}',
	'Night owl mode, {name}',
	'Up late, {name}?',
	'Quiet hours, {name}',
	'Get some sleep soon, {name}'
];

// 2 to 4am, on top of the regular late lines
const ULTRA_LATE: readonly string[] = [
	"Shouldn't you be asleep, {name}?",
	'Still awake at this hour, {name}?',
	"The sun's not even up, {name}",
	'Way past bedtime, {name}',
	"It's really late, {name}",
	'Even the servers are sleeping, {name}'
];

const BY_DAY: readonly (readonly string[])[] = [
	[
		'Happy Sunday, {name}',
		'Sunday reset, {name}',
		'Ready for the week, {name}?',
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
	['Happy Wednesday, {name}', 'Midweek, {name}', 'Halfway there, {name}'],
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

// only used while a class is actually in session, and only when the course has a colloquial name (classNames.json), {class} is that name
export interface ClassCtx {
	course: string;
	first: boolean;
	last: boolean;
	frac: number;
	left: number;
	gone: number;
}

const IN_CLASS: readonly string[] = [
	'Sneaking a look during {class}, {name}',
	'Mid-{class}, {name}',
	'{class} is on, {name}',
	'Eyes up soon, {name}'
];

const FIRST_PERIOD: readonly string[] = [
	'First period, {name}',
	'Starting the day in {class}, {name}',
	'{class} to kick things off, {name}'
];

const LAST_PERIOD: readonly string[] = [
	'Last class of the day, {name}',
	'Almost out of {class}, {name}',
	'One more bell, {name}'
];

const JUST_STARTED: readonly string[] = ['Class just started, {name}', 'That was quick, {name}', 'Already, {name}?'];
const HALFWAY: readonly string[] = ['Halfway through {class}, {name}', 'Half of {class} down, {name}'];
const PAST_HALF: readonly string[] = ['More behind you than ahead, {name}', 'The downhill half of {class}, {name}'];
const LAST_TEN: readonly string[] = ['{left} minutes left, {name}', 'Almost out of {class}, {name}'];
const LAST_TWO: readonly string[] = ['Any second now, {name}', 'Pack up soon, {name}', 'Watching the clock, {name}?'];

const progressOf = (c: ClassCtx): readonly string[] =>
	c.left <= 2 ? LAST_TWO : c.left <= 10 ? LAST_TEN : c.gone < 5 ? JUST_STARTED : c.frac >= 0.8 ? [] : c.frac >= 0.55 ? PAST_HALF : c.frac >= 0.45 ? HALFWAY : [];

// matched against the raw upper-case skyward course name
const BY_SUBJECT: ReadonlyArray<{ re: RegExp; lines: readonly string[] }> = [
	{ re: /MATH|ALG|GEOM|CALC|STAT|TRIG/, lines: ['Numbers in {class}, {name}', 'Checking grades during math, {name}', 'Show your work, {name}'] },
	{ re: /\bENG\b|ENGLISH|\bELA\b|LITER|JOURN|WRITING|READING/, lines: ['Between paragraphs in {class}, {name}', 'Plot twist, {name}', 'Reading between the lines, {name}'] },
	{ re: /HIST|GOV|ECON|GEOG|PSYCH|SOCIO/, lines: ['History is being made in {class}, {name}', 'Taking notes in {class}, {name}', 'Primary source: you, {name}'] },
	{ re: /\bSCI\b|SCIENCE|BIO|CHEM|PHYS|ANAT|ENVIRON|AQUA/, lines: ['Lab mode, {name}', 'Hypothesis: grades are fine, {name}', 'Science time, {name}'] },
	{ re: /\bPE\b|ATHLET|HEALTH|FITNESS|DANCE|COACH/, lines: ['Catching your breath in {class}, {name}', 'Suited up for {class}, {name}', 'Warm-up lap, {name}'] },
	{ re: /BAND|CHOIR|ORCH|MUSIC|THEAT/, lines: ['Rehearsal break, {name}', 'Between measures, {name}', 'In tune with {class}, {name}'] },
	{ re: /\bART\b|DRAW|PAINT|CERAM|PHOTO|DESIGN|ANIM/, lines: ['Creative break, {name}', 'Sketching out {class}, {name}'] },
	{ re: /SPANISH|FRENCH|GERMAN|CHINESE|LATIN|JAPAN|\bASL\b/, lines: ['Hola, {name}', 'Bonjour, {name}', 'Language class, {name}'] },
	{ re: /COMP|\bCS\b|PROGRAM|CODING|ROBOT|CYBER/, lines: ['Compiling in {class}, {name}', 'No bugs in your grades, hopefully, {name}'] }
];

// any time of day, about one of the student's own classes (one with a colloquial name, picked at random)
const ANY_CLASS: readonly string[] = [
	"How's {class} going, {name}?",
	"How's {class} treating you, {name}?",
	'Keeping up with {class}, {name}?',
	'All good in {class}, {name}?'
];

const PASSING: readonly string[] = [
	'Between classes, {name}',
	'Walk and scroll, {name}?',
	'Passing period, {name}',
	'Quick look between bells, {name}',
	'On the move, {name}'
];

const PASSING_CLASS: readonly string[] = [
	'Off to {class}, {name}',
	'Quick look before {class}, {name}',
	'{class} is next, {name}',
	'Heading to {class}, {name}?'
];

const BURST: readonly string[] = ['Back already, {name}?', 'Checking again, {name}?', 'Right back here, {name}', 'Chill on the refreshing, {name}'];

const BURST_STILL: readonly string[] = [
	'Nothing new since your last look, {name}',
	'Still the same grades, {name}',
	"The gradebook hasn't moved, {name}"
];

const ORDINALS: Record<number, string> = { 3: 'Third', 4: 'Fourth', 5: 'Fifth', 6: 'Sixth' };

export interface GreetCtx {
	passing?: string | null;
	opens?: number | null;
	still?: boolean;
	left?: number | null;
}

function weigh(pool: string[], lines: readonly string[], share: number): void {
	const n = Math.ceil((pool.length * share) / ((1 - share) * lines.length));
	for (let i = 0; i < n; i++) pool.push(...lines);
}

// a name opening the line is capitalised, mid-line it stays as written ("Mid-calc", "Calc is on")
const fill = (line: string, nick: string): string =>
	line.startsWith('{class}') ? nick[0]!.toUpperCase() + nick.slice(1) + line.slice(7).replaceAll('{class}', nick) : line.replaceAll('{class}', nick);

function partOf(h: number): readonly string[] {
	if (h >= 2 && h < 4) return [...ULTRA_LATE, ...ULTRA_LATE, ...LATE];
	if (h < 5 || h >= 21) return LATE;
	if (h < 9) return [...EARLY, ...MORNING];
	if (h < 12) return MORNING;
	if (h < 14) return AFTERNOON;
	if (h < 17) return [...AFTERNOON, ...LATE_AFTERNOON];
	return EVENING;
}

export function greeting(
	name: string,
	at = new Date(),
	pick = Math.random,
	cls: ClassCtx | null = null,
	courses: readonly string[] = [],
	ctx: GreetCtx = {}
): string {
	const part = partOf(at.getHours());
	const pool = [...part, ...part, ...(BY_DAY[at.getDay()] ?? []), ...ANYTIME];
	// no colloquial name for this course, no class greeting
	let nick = cls ? colloquial(cls.course) : ctx.passing ? colloquial(ctx.passing) : null;
	// outside class, sometimes ask about one of their classes instead; a second draw so the class isn't tied to the line
	const named = cls || ctx.passing ? [] : courses.map(colloquial).filter((n): n is string => n != null);
	if (named.length) {
		nick = named[Math.floor(((pick() * 7919) % 1) * named.length)]!;
		pool.push(...ANY_CLASS);
	}
	const progress = cls ? progressOf(cls).filter((l) => nick || !l.includes('{class}')) : [];
	if (cls && nick) {
		const raw = cls.course.toUpperCase();
		const mine = [
			...IN_CLASS,
			...(cls.first ? FIRST_PERIOD : []),
			...(cls.last ? LAST_PERIOD : []),
			...(BY_SUBJECT.find((s) => s.re.test(raw))?.lines ?? [])
		].filter((l) => !progress.includes(l));
		// weighted so a class greeting shows up often while you're in one
		pool.push(...mine, ...mine, ...mine);
	}
	if (progress.length) weigh(pool, progress, 0.25);
	if (ctx.passing) weigh(pool, [...PASSING, ...(nick ? PASSING_CLASS : [])], 0.6);
	if (ctx.opens != null) {
		const said = ORDINALS[ctx.opens];
		const count = said ? `${said} time in a minute, {name}` : `${ctx.opens} opens in a minute, {name}`;
		weigh(pool, [count, ...BURST, ...(ctx.still ? BURST_STILL : [])], 0.5);
	}
	// re-run every tick with the same pick, so a {left} line counts down
	const left = ctx.left === undefined ? (cls?.left ?? null) : ctx.left;
	const clean = pool.filter((l) => !l.includes('{left}'));
	const drawn = pool[Math.floor(pick() * pool.length)] ?? 'Hello';
	const raw = left == null && drawn.includes('{left}') ? (clean[Math.floor(pick() * clean.length)] ?? 'Hello') : drawn;
	const line = fill(raw, nick ?? 'class').replace('{left} minutes', left === 1 ? '1 minute' : `${left} minutes`);
	const first = name.trim();
	return first
		? line.replaceAll('{name}', first)
		: line
				.replace(/,\s*\{name\}/, '')
				.replace(/ \{name\}(?=[?.]$)/, '')
				.replaceAll('{name}', 'there');
}
