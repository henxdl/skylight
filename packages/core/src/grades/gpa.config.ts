// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
export interface GpaConfig {
	scale: ReadonlyArray<{ min: number; points: number }>;
	levelBonus: Readonly<Record<string, number>>;
	bonusMinBasePoints: number;
	classify(courseName: string, schoolYear?: string): string;
	excludedFromGpa(courseName: string, schoolYear?: string): boolean;
	excludedAtSchool(courseName: string, school: string, schoolYear?: string): boolean;
	countsForRank(courseName: string): boolean;
	unweightedScope: 'all' | 'current-year';
	// null = ranked gpa averages every core semester, a number keeps only the best that many per subject
	rankBest: number | null;
	// which core subject a ranked course belongs to, null when it doesn't count for rank
	rankSubject(courseName: string): number | null;
}

// 97+ is 4.0, each tier below drops 0.2, except 70 drops 0.4 from the 71 tier
const SCALE: GpaConfig['scale'] = [
	{ min: 97, points: 4.0 },
	{ min: 93, points: 3.8 },
	{ min: 90, points: 3.6 },
	{ min: 87, points: 3.4 },
	{ min: 83, points: 3.2 },
	{ min: 80, points: 3.0 },
	{ min: 77, points: 2.8 },
	{ min: 73, points: 2.6 },
	{ min: 71, points: 2.4 },
	{ min: 70, points: 2.0 },
	{ min: 0, points: 0 }
];

// hand-picked rank exceptions the name-based rule misses, matched as a substring
export const RANK_INCLUDE: readonly string[] = [
	'ENGINEERING SCIENCE',
	'DIGITAL ELECTRONICS'
];
// ap csa is spelled several ways across schedule and history (comp sci a ap, apcsa, cs a, comp sc-a)
const CSA = /\bAP ?CSA\b|\b(?:COMP(?:UTER)?\.? ?SC(?:I(?:ENCE)?)?\.?|C\.?S(?:CI)?\.?) ?-? ?A\b/;
export const RANK_EXCLUDE: readonly string[] = ['EUROPEAN HIST'];

// forced by hand since the name alone can't tell you the level (both ap-weighted, 5.0 at 100)
export const LEVEL_OVERRIDES: Readonly<Record<string, string>> = {
	'ENGINEERING SCIENCE': 'ap',
	'DIGITAL ELECTRONICS': 'ap'
};

// a course code can be reused, so an override can be pinned to school years
export const OVERRIDE_YEARS: Readonly<Record<string, readonly string[]>> = {};

export function overrideApplies(
	key: string,
	schoolYear: string | undefined,
	years: Readonly<Record<string, readonly string[]>> = OVERRIDE_YEARS
): boolean {
	const only = years[key];
	return !only || !schoolYear || only.includes(schoolYear);
}

// the only middle school classes that count: hs math, languages, health, and anything labelled hs credit
export const MS_HS_CREDIT: readonly RegExp[] = [
	/SPAN(ISH)?|FRENCH|GERMAN|LATIN|CHINESE|MANDARIN|JAPANESE|ARABIC|\bASL\b|AM SIGN|RUSSIAN|KOREAN/,
	/\bALG(EBRA)?\b|\bGEOM(ETRY)?\b|PRECALC|\bCALC(ULUS)?\b/,
	/\bHLTH|\bHEALTH\b/,
	/\bHS CRED/
];

const isMiddle = (school: string): boolean => /\b(?:middle|intermediate|(?:junior|jr\.?) high|ms|jh)\b/i.test(school);

// exported separately since attendance's exemption rule only cares about these two plus ap-level
export const ENGLISH_SUBJECT =
	/\bENG(LISH)?\b|\bL\/A|LANGUAGE ARTS|LITERATURE|COMPOSITION|RHETORIC/;
export const MATH_SUBJECT =
	/\bMATH\b|\bALG(EBRA)?\b|\bGEOM(ETRY)?\b|\bCALC(ULUS)?\b|PRECALC|\bTRIG|\bSTAT(ISTICS)?\b/;

const CORE_SUBJECTS: readonly RegExp[] = [
	ENGLISH_SUBJECT,
	MATH_SUBJECT,
	/\bBIO(LOGY)?\b|\bCHEM(ISTRY)?\b|\bPHYS(ICS)?\b|\bSCI\b|ENVIRONMENTAL SCIENCE|\bAQUATIC|ASTRONOMY|GEOLOGY|ANATOMY/,
	/\bHIST(ORY)?\b|\bGEO(GRAPHY)?\b|GOVERNMENT|\bGOVT\b|ECONOMICS|\bECON\b/
];

// comp sci would otherwise read as science through \bSCI\b
const NOT_CORE = /ENGINEERING|\bCOMP(?:UTER)?\.? ?SC(?:I|IENCE)?\b|ROBOTICS|\bPE\b/;

// a web page shows odd spaces, soft hyphens and other invisible marks as plain text, but the patterns would miss them
const norm = (s: string) =>
	s
		.normalize('NFKC')
		.replace(/[\s\p{Z}\u200b-\u200d\ufeff]+/gu, ' ')
		.replace(/\p{Cf}+/gu, '')
		.trim()
		.toUpperCase();

const DUAL_CREDIT = /\bDC\b|DUAL CREDIT/;
export const isDualCredit = (name: string): boolean => DUAL_CREDIT.test(norm(name));

// classes graduating before this use the legacy rules, 9th grade in 2026-27 is the first class on the new ones
export const NEW_GPA_FROM_CLASS = 2030;

// legacy system, graduating classes before 2030
export const PLANO_GPA_CONFIG: GpaConfig = {
	scale: SCALE,
	levelBonus: { regular: 0, honors: 0.5, ap: 1 },
	// 70 is the lowest passing grade, nothing below earns the level bonus
	bonusMinBasePoints: 2.0,
	classify(name, schoolYear) {
		const n = norm(name);
		const forced = Object.entries(LEVEL_OVERRIDES).find(
			([key]) => n.includes(key) && overrideApplies(key, schoolYear)
		)?.[1];
		if (forced) return forced;
		// pre-ap is honors, check first since the hyphen makes "ap" look like a separate word
		if (/PRE[- ]?AP|\bPAP\b/.test(n)) return 'honors';
		if (CSA.test(n) || DUAL_CREDIT.test(n) || /\bAP\b|\bAPGT\b|CAPSTONE|\bIB\b|ONRAMPS/.test(n)) return 'ap';
		if (/\bH\b|\bIH\b|\bHON(?:ORS)?\b|\bGT\b|\bPAP\b|PRE-?AP/.test(n)) return 'honors';
		return 'regular';
	},
	// cbe/eschools spelling in skyward is unconfirmed, hence the loose "online" match too
	excludedFromGpa: (name) =>
		/^ADVISORY\b|\bAIDE\b|ELEC INIT CRED|\bCBE\b|E-?SCHOOL|\bONLINE\b/.test(norm(name)),
	// middle school work doesn't count unless it carries high school credit
	excludedAtSchool: (name, school) =>
		isMiddle(school) && !MS_HS_CREDIT.some((re) => re.test(norm(name))),
	countsForRank(name) {
		const n = norm(name);
		if (RANK_EXCLUDE.some((x) => n.includes(norm(x)))) return false;
		if (CSA.test(n) || RANK_INCLUDE.some((x) => n.includes(norm(x)))) return true;
		return !NOT_CORE.test(n) && CORE_SUBJECTS.some((re) => re.test(n));
	},
	unweightedScope: 'all',
	rankBest: null,
	rankSubject(name) {
		if (!this.countsForRank(name)) return null;
		const n = norm(name);
		const i = NOT_CORE.test(n) ? -1 : CORE_SUBJECTS.findIndex((re) => re.test(n));
		// the hand-picked rank exceptions (engineering science and so on) get a bucket of their own
		return i >= 0 ? i : CORE_SUBJECTS.length;
	}
};

// latin(?! am) keeps latin american history in, and \b keeps language arts in
const FOREIGN_LANGUAGE =
	/\b(?:SPAN(?:ISH)?|FRENCH|GERMAN|LATIN(?! AM)|CHINESE|MANDARIN|JAPANESE|ARABIC|ASL|AM SIGN|RUSSIAN|KOREAN|ITALIAN|HEBREW|HINDI|FOREIGN LANG|WORLD LANG)\b/;

const CBE = /\bCBE\b|CREDIT BY EXAM/;
// plano only counts exams taken from aug 1 2026, the day this school year starts
const CBE_FROM_YEAR = '2026-2027';

const MS_2030: readonly RegExp[] = [
	/(?<!PRE[- ]?)\bALG(?:EBRA)? ?(?:1|I)?\b(?! ?(?:[2-9]|I[IV]))/,
	/\bGEOM(?:ETRY)?\b/,
	CBE
];
const countsFromMiddle = (name: string): boolean => MS_2030.some((re) => re.test(norm(name)));

// class of 2030 and later: online and elective credit count
export const PLANO_GPA_CONFIG_2030: GpaConfig = {
	...PLANO_GPA_CONFIG,
	excludedFromGpa(name, schoolYear) {
		const n = norm(name);
		if (CBE.test(n) && schoolYear && schoolYear < CBE_FROM_YEAR) return true;
		return /^ADVISORY\b|\bAIDE\b/.test(n);
	},
	excludedAtSchool: (name, school) => isMiddle(school) && !countsFromMiddle(name),
	// ap spanish literature would otherwise rank as english
	countsForRank: (name) => !FOREIGN_LANGUAGE.test(norm(name)) && PLANO_GPA_CONFIG.countsForRank(name),
	rankBest: 8
};

// current classes carry no school or year, so grade level stands in
const PLANO_GPA_CONFIG_2030_MIDDLE: GpaConfig = {
	...PLANO_GPA_CONFIG_2030,
	excludedFromGpa: (name, schoolYear) =>
		PLANO_GPA_CONFIG_2030.excludedFromGpa(name, schoolYear) || (!schoolYear && !countsFromMiddle(name))
};

// unknown class year keeps the legacy rules, which is what every existing account was on
export function gpaConfigFor(classYear: number | null, level?: number | null): GpaConfig {
	if (classYear == null || classYear < NEW_GPA_FROM_CLASS) return PLANO_GPA_CONFIG;
	return level != null && level < 9 ? PLANO_GPA_CONFIG_2030_MIDDLE : PLANO_GPA_CONFIG_2030;
}

export const GPA_RULES = ['auto', 'pre-2030', 'post-2030'] as const;
export type GpaRules = (typeof GPA_RULES)[number];
export const isGpaRules = (v: unknown): v is GpaRules => GPA_RULES.some((r) => r === v);

export function applyGpaRules(classYear: number | null, rules: GpaRules): number | null {
	if (rules === 'post-2030') return classYear != null && classYear >= NEW_GPA_FROM_CLASS ? classYear : NEW_GPA_FROM_CLASS;
	if (rules === 'pre-2030') return classYear != null && classYear < NEW_GPA_FROM_CLASS ? classYear : NEW_GPA_FROM_CLASS - 1;
	return classYear;
}
