// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { colloquial } from './classNames';

// no name given: ", {name}" and a {name} right before the ? drop, any other bare "{name}" becomes "there"
const ANYTIME: readonly string[] = [
	'Welcome back, {name}',
	'Hey {name}',
	'Hi {name}',
	'Hello, {name}',
	'Good to see you, {name}',
	'Nice to see you',
	'Back again?',
	'Hey there',
	"What's up?",
	"How's it going?",
	'How are things?',
	'Ready when you are',
	"Let's take a look",
	"Let's see where things stand",
	'Checking in',
	'Good timing',
	"Glad you're here",
	'Your grades, right now.',
	"Here's where things stand",
	"Here's the latest",
	'Everything in one place',
	"What's new?",
	'Welcome in',
	'Good to have you back'
];

const MORNING: readonly string[] = [
	'Good morning, {name}',
	'Morning',
	'A fresh day',
	"Morning, here's where you stand",
	'New day',
	'Off to a good start',
	"Good morning, let's see where things stand"
];

// before 9, "up early" at 11am reads wrong
const EARLY: readonly string[] = [
	'Rise and shine',
	'Up and at it',
	'Early start',
	'Before the first bell',
	'Checking in before class?',
	'Bright and early',
	'Up early?'
];

const AFTERNOON: readonly string[] = [
	'Good afternoon, {name}',
	'Afternoon',
	'Halfway through the day',
	"Hope the day's going well",
	'Made it past lunch',
	"How's the day been?",
	'Afternoon check-in',
	'Keep going',
	'Good to see you this afternoon',
	"Good afternoon, here's where things stand"
];

// 2 to 5pm, the end of the school day
const LATE_AFTERNOON: readonly string[] = ['Almost time to head home', "School's out soon"];

const EVENING: readonly string[] = [
	'Good evening, {name}',
	'Evening',
	'Hope the day went well',
	'Winding down',
	'How was school?',
	'A calm evening',
	'Time to catch up',
	'Evening check-in',
	'Settling in',
	"Evening, here's where things stand"
];

const LATE: readonly string[] = [
	'Still up?',
	'Late night?',
	'Burning the midnight oil?',
	'Getting some work done?',
	'Good night soon',
	'One last look before bed?',
	'Night owl mode',
	'Up late?',
	'Quiet hours',
	'Get some sleep soon'
];

// 2 to 4am, on top of the regular late lines
const ULTRA_LATE: readonly string[] = [
	"Shouldn't you be asleep?",
	'Still awake at this hour?',
	"The sun's not even up",
	'Way past bedtime',
	"It's really late",
	'Even the servers are sleeping'
];

const BY_DAY: readonly (readonly string[])[] = [
	[
		'Happy Sunday',
		'Sunday reset',
		'Ready for the week?',
		'A slow Sunday',
		'Sunday planning'
	],
	[
		'Happy Monday',
		'Monday again',
		'A fresh week',
		"Let's start the week right",
		'Monday morning energy'
	],
	[
		'Happy Tuesday',
		"It's Tuesday",
		'Second day of the week',
		'Tuesday check-in'
	],
	['Happy Wednesday', 'Midweek already', 'Halfway there'],
	[
		'Happy Thursday',
		'Almost Friday',
		'Thursday check-in',
		'One more day'
	],
	[
		'Happy Friday',
		"It's Friday",
		'Friday at last',
		'Almost the weekend',
		'Finish strong'
	],
	[
		'Happy Saturday',
		"It's Saturday",
		'Enjoy the weekend',
		'A day off',
		'Weekend check-in'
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
	'Sneaking a look during {class}?',
	'Mid-{class}',
	'{class} is on',
	'Eyes up soon'
];

const FIRST_PERIOD: readonly string[] = [
	'First period',
	'Starting the day in {class}',
	'{class} to kick things off'
];

const LAST_PERIOD: readonly string[] = [
	'Last class of the day',
	'Almost out of {class}',
	'One more bell'
];

const JUST_STARTED: readonly string[] = ['Class just started', 'That was quick', 'Already?'];
const HALFWAY: readonly string[] = ['Halfway through {class}', 'Half of {class} down'];
const PAST_HALF: readonly string[] = ['More behind you than ahead', 'The downhill half of {class}'];
const LAST_TEN: readonly string[] = ['{left} minutes left', 'Almost out of {class}'];
const LAST_TWO: readonly string[] = ['Any second now', 'Pack up soon', 'Watching the clock?'];

const progressOf = (c: ClassCtx): readonly string[] =>
	c.left <= 2 ? LAST_TWO : c.left <= 10 ? LAST_TEN : c.gone < 5 ? JUST_STARTED : c.frac >= 0.8 ? [] : c.frac >= 0.55 ? PAST_HALF : c.frac >= 0.45 ? HALFWAY : [];

// matched against the raw upper-case skyward course name
const BY_SUBJECT: ReadonlyArray<{ re: RegExp; lines: readonly string[] }> = [
	{ re: /MATH|ALG|GEOM|CALC|STAT|TRIG/, lines: ['Numbers in {class}', 'Checking grades during math', 'Show your work'] },
	{ re: /\bENG\b|ENGLISH|\bELA\b|LITER|JOURN|WRITING|READING/, lines: ['Between paragraphs in {class}', 'Plot twist', 'Reading between the lines'] },
	{ re: /HIST|GOV|ECON|GEOG|PSYCH|SOCIO/, lines: ['History is being made in {class}', 'Taking notes in {class}?', 'Primary source: you'] },
	{ re: /\bSCI\b|SCIENCE|BIO|CHEM|PHYS|ANAT|ENVIRON|AQUA/, lines: ['Lab mode', 'Hypothesis: grades are fine', 'Science time'] },
	{ re: /\bPE\b|ATHLET|HEALTH|FITNESS|DANCE|COACH/, lines: ['Catching your breath in {class}', 'Suited up for {class}', 'Warm-up lap'] },
	{ re: /BAND|CHOIR|ORCH|MUSIC|THEAT/, lines: ['Rehearsal break', 'Between measures', 'In tune with {class}'] },
	{ re: /\bART\b|DRAW|PAINT|CERAM|PHOTO|DESIGN|ANIM/, lines: ['Creative break', 'Sketching out {class}'] },
	{ re: /SPANISH|FRENCH|GERMAN|CHINESE|LATIN|JAPAN|\bASL\b/, lines: ['Hola, {name}', 'Bonjour, {name}', 'Language class'] },
	{ re: /COMP|\bCS\b|PROGRAM|CODING|ROBOT|CYBER/, lines: ['Compiling in {class}', 'No bugs in your grades, hopefully'] }
];

// any time of day, about one of the student's own classes (one with a colloquial name, picked at random)
const ANY_CLASS: readonly string[] = [
	"How's {class} going?",
	"How's {class} treating you?",
	'Keeping up with {class}?',
	'All good in {class}?'
];

const PASSING: readonly string[] = [
	'Between classes',
	'Walk and scroll?',
	'Passing period',
	'Quick look between bells',
	'On the move'
];

const PASSING_CLASS: readonly string[] = [
	'Off to {class}',
	'Quick look before {class}',
	'{class} is next',
	'Heading to {class}?'
];

const BURST: readonly string[] = ['Back already?', 'Checking again?', 'Right back here', 'Chill on the refreshing'];

const BURST_STILL: readonly string[] = [
	'Nothing new since your last look',
	'Still the same grades',
	"The gradebook hasn't moved"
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
		const count = said ? `${said} time in a minute` : `${ctx.opens} opens in a minute`;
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
