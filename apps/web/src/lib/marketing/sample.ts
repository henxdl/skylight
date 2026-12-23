// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
// the one made-up student every marketing mock shows, core stays out of the marketing bundle
export interface Work {
	name: string;
	earned: number;
	possible: number;
}

export interface SampleCourse {
	name: string;
	period: number;
	nw1: number;
	nw2: number;
}

export interface Move {
	course: string;
	name: string;
	category: 'Major' | 'Minor';
	earned: number;
	possible: number;
	from: number;
	to: number;
}

export const WEIGHTS = { major: 60, minor: 40 };

export const pctOf = (items: readonly Work[]): number =>
	(items.reduce((s, i) => s + i.earned, 0) / items.reduce((s, i) => s + i.possible, 0)) * 100;

export const weighted = (majors: readonly Work[], minors: readonly Work[]): number =>
	(WEIGHTS.major * pctOf(majors) + WEIGHTS.minor * pctOf(minors)) / 100;

export const round1 = (n: number): number => Math.round(n * 10) / 10;
export const signed = (d: number, dp = 1): string => `${d > 0 ? '+' : d < 0 ? '−' : '±'}${Math.abs(d).toFixed(dp)}`;
export const semOf = (c: SampleCourse): number => round1((c.nw1 + c.nw2) / 2);

export const UNIT_1: Work = { name: 'Unit 1 Exam', earned: 97, possible: 100 };
export const UNIT_2: Work = { name: 'Unit 2 Exam', earned: 100, possible: 100 };
export const QUIZ: Work = { name: 'Derivative quiz', earned: 49, possible: 50 };
export const RATES: Work = { name: 'Related rates quiz', earned: 50, possible: 50 };
const NEXT: Work = { name: 'next test', earned: 88, possible: 100 };

const MAJORS = [UNIT_1, UNIT_2];
const MINORS = [QUIZ, RATES];

export const CALC = {
	major: round1(pctOf(MAJORS)),
	minor: round1(pctOf(MINORS)),
	now: round1(weighted(MAJORS, MINORS)),
	beforeExam: round1(weighted([UNIT_1], MINORS)),
	beforeQuiz: round1(weighted([UNIT_1], [RATES])),
	whatIf: round1(weighted([...MAJORS, NEXT], MINORS))
};

export const GOAL = { target: 97, need: 90 };

export const CALCULUS: SampleCourse = { name: 'AP Calculus BC', period: 1, nw1: 96.1, nw2: CALC.now };
export const PHYSICS: SampleCourse = { name: 'AP Physics 1', period: 2, nw1: 86.4, nw2: 88.2 };
export const ENGLISH: SampleCourse = { name: 'English III', period: 4, nw1: 93.5, nw2: 94.9 };

export const COURSES: readonly SampleCourse[] = [
	CALCULUS,
	PHYSICS,
	ENGLISH,
	{ name: 'AP US History', period: 5, nw1: 85.0, nw2: 84.4 },
	{ name: 'Spanish III', period: 6, nw1: 92.3, nw2: 93.1 },
	{ name: 'Band', period: 7, nw1: 98.4, nw2: 99.0 }
];

export const GPA = { ranked: 4.83, cumulative: 4.61, unweighted: 3.94 };

export const MOVES = {
	exam: { course: CALCULUS.name, ...UNIT_2, category: 'Major', from: CALC.beforeExam, to: CALC.now },
	quiz: { course: CALCULUS.name, ...QUIZ, category: 'Minor', from: CALC.beforeQuiz, to: CALC.beforeExam },
	lab: { course: PHYSICS.name, name: 'Lab report', category: 'Minor', earned: 96, possible: 100, from: 87.4, to: PHYSICS.nw2 },
	essay: { course: ENGLISH.name, name: 'Essay 2', category: 'Major', earned: 88, possible: 100, from: 95.4, to: ENGLISH.nw2 }
} satisfies Record<string, Move>;
