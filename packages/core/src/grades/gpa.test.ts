// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { basePoints, computeGpaReport, countsInGpa, headline, roundGpa, weightedPoints, type GpaCourse } from './gpa.js';
import { PLANO_GPA_CONFIG as CFG, PLANO_GPA_CONFIG_2030, applyGpaRules, gpaConfigFor, isGpaRules, overrideApplies } from './gpa.config.js';

describe('base scale: 4.0 at 97+, minus 0.2 per tier, 70 minus a further 0.4', () => {
	const cases: Array<[number, number]> = [
		[100, 4.0], [97, 4.0],
		[96, 3.8], [93, 3.8],
		[92, 3.6], [90, 3.6],
		[89, 3.4], [87, 3.4],
		[86, 3.2], [83, 3.2],
		[82, 3.0], [80, 3.0],
		[79, 2.8], [77, 2.8],
		[76, 2.6], [73, 2.6],
		[72, 2.4], [71, 2.4],
		[70, 2.0],
		[69, 0], [0, 0]
	];
	it.each(cases)('%d%% is %f points', (percent, points) => {
		expect(basePoints(percent)).toBeCloseTo(points);
	});

	it('rounds to a whole percent first, as Skyward does', () => {
		expect(basePoints(96.6)).toBe(4.0);
		expect(basePoints(96.4)).toBe(3.8);
		expect(basePoints(69.5)).toBe(2.0);
		expect(basePoints(69.4)).toBe(0);
	});

	it("rounds 79.497 up like skyward's 79.50 (student report)", () => {
		expect(basePoints(79.497)).toBe(basePoints(80));
		expect(basePoints(79.494)).toBe(basePoints(79));
		expect(basePoints(89.5)).toBe(basePoints(90));
	});

	it('steps are 0.2 apart everywhere except 71 to 70', () => {
		const steps = CFG.scale.slice(0, -2).map((band, i) => +(band.points - CFG.scale[i + 1]!.points).toFixed(2));
		expect(steps).toEqual([0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.4]);
	});
});

describe('level weighting: honors +0.5, AP +1.0, none for a failing grade', () => {
	it('classifies course names', () => {
		const level = CFG.classify;
		for (const n of ['AP CAPSTONE AP SEMINAR', 'HUM W HISTORY APGT', 'CALCULUS BC AP', 'ENGINEERING SCIENCE', 'DIGITAL ELECTRONICS', 'PLTW DIGITAL ELECTRONICS', 'DUAL CREDIT ENGLISH', 'BIOLOGY IB', 'CS DC']) expect(level(n)).toBe('ap');
		for (const n of ['SPANISH 3 H', 'HUMANITIES ENG 1 GT', 'PHYSICS PAP', 'BIO 1 H', 'CHEM PRE-AP', 'ENGLISH 2 IH', 'ALG 2 IH']) expect(level(n)).toBe('honors');
		for (const n of ['CHOIR CONCERT 2', 'ALG 2 ELEC INIT CRED', 'MR 8 GEOM']) expect(level(n)).toBe('regular');
	});

	it('adds the bonus to passing grades only', () => {
		expect(weightedPoints('CALCULUS BC AP', 91)).toBeCloseTo(4.6);
		expect(weightedPoints('SPANISH 3 H', 91)).toBeCloseTo(4.1);
		expect(weightedPoints('ENGLISH 2 IH', 100)).toBeCloseTo(4.5);
		expect(weightedPoints('CHOIR CONCERT 2', 91)).toBeCloseTo(3.6);
		expect(weightedPoints('ENGINEERING SCIENCE', 100)).toBeCloseTo(5.0);
		expect(weightedPoints('ENGINEERING SCIENCE', 96)).toBeCloseTo(4.8);
		expect(weightedPoints('DIGITAL ELECTRONICS', 100)).toBeCloseTo(5.0);
		expect(weightedPoints('CALCULUS BC AP', 70)).toBeCloseTo(3.0);
		expect(weightedPoints('CALCULUS BC AP', 65)).toBe(0);
	});
});

describe('which courses count', () => {
	it('excludes Advisory, aide and elective-initial-credit courses from every GPA', () => {
		for (const n of ['ADVISORY 10', 'OFFICE AIDE (SEM ONLY)', 'OFFICE AIDE - L', 'ALG 2 ELEC INIT CRED', 'CHEM ELEC INIT CRED']) expect(CFG.excludedFromGpa(n)).toBe(true);
		for (const n of ['CALCULUS BC AP', 'CHOIR CONCERT 2']) expect(CFG.excludedFromGpa(n)).toBe(false);
	});

	it('excludes CBE/eSchools courses from every GPA', () => {
		for (const n of ['CBE ALGEBRA 1', 'ESCHOOL ENGLISH 2', 'E-SCHOOL BIOLOGY', 'ONLINE US HISTORY']) expect(CFG.excludedFromGpa(n)).toBe(true);
	});

	it('excludes classes from a school whose name contains " middle " (case-insensitive) unless they carry hs credit', () => {
		const ms = (n: string, school: string) => CFG.excludedAtSchool(n, school);
		for (const n of ['SCI 8 H', 'CHOIR 7', 'PE 8', 'GATEWAY TO TECH']) expect(ms(n, 'Haggard Middle School'), n).toBe(true);
		expect(ms('PE 8', 'HAGGARD MIDDLE SCHOOL')).toBe(true);
		expect(ms('PE 8', 'haggard middle school')).toBe(true);
		for (const n of ['SPANISH 1 H', 'MR 8 H GEOM', 'GT MATH 7 H ALG 1', 'ART 8 HS CRED']) expect(ms(n, 'Haggard Middle School'), n).toBe(false);
		expect(ms('SCI 8 H', 'Example High')).toBe(false);
		expect(ms('SCI 8 H', 'Middleton High')).toBe(false);
		for (const s of ['Example Intermediate', 'Example Junior High', 'Example Jr High', 'Example MS', 'Example JH']) expect(ms('SCI 8 H', s), s).toBe(true);
	});

	it('leaves middle school courses out of every gpa unless they carry hs credit, and flags them as discounted', () => {
		const ms: GpaCourse = { name: 'SCI 8 H', percent: 100, credit: 0.5, school: 'Haggard Middle School' };
		const msHs: GpaCourse = { name: 'MR 8 H GEOM', percent: 90, credit: 0.5, school: 'Haggard Middle School' };
		const hs: GpaCourse = { name: 'GEOMETRY', percent: 80, credit: 0.5, school: 'Plano East Senior High' };
		expect(countsInGpa(ms)).toBe(false);
		expect(countsInGpa(msHs)).toBe(true);
		expect(countsInGpa(hs)).toBe(true);
		const r = computeGpaReport([], [ms, msHs, hs]);
		expect(r.unweighted.finished).toBeCloseTo(3.3);
	});

	it('counts core classes for rank: English, math, science, history', () => {
		const core = ['CALCULUS BC AP', 'PRECALCULUS AP', 'ALG 2 ELEC INIT CRED', 'MR 8 H GEOM', 'GT MATH 7 H ALG 1',
			'HUMANITIES ENG 1 GT', 'ENG L/A8H', 'ENVIRONMENTAL SCIENCE AP', 'BIO 1 H', 'SCI 8 H', 'CHEM ELEC INIT CRED',
			'HUM W HISTORY APGT', 'HUMAN GEO AP', 'US HIST 8 PC',
			'ENGINEERING SCIENCE', 'PLTW DIGITAL ELECTRONICS', 'AP COMPUTER SCIENCE A', 'COMPUTER SCIENCE A AP', 'COMP SCI A AP', 'AP Computer Science A', 'APCSA', 'AP CS A'];
		for (const n of core) expect(CFG.countsForRank(n), n).toBe(true);
	});

	it('leaves electives out of rank, including ones with a core word in the name', () => {
		const other = ['SPANISH 4 AP', 'CHOIR CONCERT 2', 'ENGINEERING PRINCIPLES', 'COMPUTER SCIENCE PRINCIPLES AP', 'COMPUTER SCIENCE 2 H', 'ROBOTICS A', 'SOCCER 1 B', 'AP CAPSTONE AP SEMINAR'];
		for (const n of other) expect(CFG.countsForRank(n), n).toBe(false);
	});

	it('ranks ap computer science a under every spelling, ap-weighted, in its own subject on both systems', () => {
		const csa = ['AP Computer Science A', 'AP COMPUTER SCIENCE A', 'AP COMP SCI A', 'Comp Sci A AP', 'COMP SCI A AP', 'APCSA', 'AP CSA',
			'AP CS A', 'AP CS-A', 'AP COMPSCI A', 'AP COMP SC A', 'AP CSCI A', 'AP COMPUTER SCIENCE-A', 'AP Comp. Sci. A',
			'AP Computer\u00a0Science A', 'AP Computer  Science A', 'AP Computer\u200b Science A', ' AP COMPUTER SCIENCE A\u00a0', 'AP Computer Scien\u00adce A',
			'AP Computer\u2060 Science A', 'ＡＰ Computer Science Ａ', 'AP Computer\u2003Science A'];
		const own = CFG.rankSubject('ENGINEERING SCIENCE');
		for (const n of csa) {
			expect(CFG.countsForRank(n), n).toBe(true);
			expect(PLANO_GPA_CONFIG_2030.countsForRank(n), n).toBe(true);
			expect(CFG.classify(n), n).toBe('ap');
			expect(CFG.rankSubject(n), n).toBe(own);
			expect(PLANO_GPA_CONFIG_2030.rankSubject(n), n).toBe(own);
		}
	});

	it('keeps non-ap computer science out of rank however it is abbreviated', () => {
		const cs = ['COMPUTER SCIENCE 1', 'COMP SCI 1', 'COMP SCI 2 H', 'COMPSCI 3', 'AP COMPUTER SCIENCE PRINCIPLES',
			'AP COMP SCI PRIN', 'COMP SCI PRINCIPLES AP', 'COMPUTER SCIENCE PRINCIPLES AP'];
		for (const n of cs) {
			expect(CFG.countsForRank(n), n).toBe(false);
			expect(CFG.rankSubject(n), n).toBeNull();
		}
	});

	it('keeps ap european history out of rank but still counts it for gpa', () => {
		expect(CFG.countsForRank('AP EUROPEAN HISTORY')).toBe(false);
		expect(CFG.excludedFromGpa('AP EUROPEAN HISTORY')).toBe(false);
	});
});

const c = (name: string, percent: number | null, finished?: boolean, credit = 0.5): GpaCourse =>
	({ name, percent, credit, ...(finished === undefined ? {} : { finished }) });

describe('report: finished semesters vs including the one in progress', () => {
	const prior = [c('BIO 1 H', 97), c('CHOIR CONCERT 1', 100)];
	const current = [c('CALCULUS BC AP', 91, true), c('CALCULUS BC AP', 80, false)];

	it('ranked covers only core classes; the finished value drops the in-progress semester', () => {
		const r = computeGpaReport(current, prior);
		expect(r.ranked.finished).toBeCloseTo((4.5 + 4.6) / 2);
		expect(r.ranked.withCurrent).toBeCloseTo((4.5 + 4.6 + 4.0) / 3);
	});

	it('cumulative counts every course; finished vs with current', () => {
		const r = computeGpaReport(current, prior);
		expect(r.cumulative.finished).toBeCloseTo((4.5 + 4.0 + 4.6) / 3);
		expect(r.cumulative.withCurrent).toBeCloseTo((4.5 + 4.0 + 4.6 + 4.0) / 4);
	});

	it('unweighted is cumulative over all years with no bonus', () => {
		const r = computeGpaReport(current, prior);
		expect(r.unweighted.finished).toBeCloseTo((4.0 + 4.0 + 3.6) / 3);
		expect(r.unweighted.withCurrent).toBeCloseTo((4.0 + 4.0 + 3.6 + 3.0) / 4);
	});

	it('weights by credit, so a full-credit course counts double a semester', () => {
		const r = computeGpaReport([c('ART', 100, true, 1), c('MUSIC', 80, true, 0.5)], []);
		expect(r.cumulative.finished).toBeCloseTo((4.0 * 1 + 3.0 * 0.5) / 1.5);
	});

	it('skips excluded and ungraded courses, and is null with nothing to average', () => {
		const r = computeGpaReport([c('ADVISORY 10', 100, true), c('OFFICE AIDE - L', 100, true), c('ART', null, true)], []);
		expect(r).toEqual({
			ranked: { finished: null, withCurrent: null },
			cumulative: { finished: null, withCurrent: null },
			unweighted: { finished: null, withCurrent: null }
		});
	});

	it('a course with no finished flag counts as finished', () => {
		const r = computeGpaReport([c('ART', 90)], []);
		expect(r.cumulative.finished).toBeCloseTo(3.6);
	});
});

describe('headline', () => {
	it('includes the semester in progress by default, for ranked and the rest', () => {
		const r = computeGpaReport([c('CALCULUS BC AP', 91, true), c('CALCULUS BC AP', 80, false)], [c('BIO 1 H', 97)]);
		expect(headline(r.ranked)).toBeCloseTo((4.5 + 4.6 + 4.0) / 3);
		expect(headline(r.cumulative)).toBeCloseTo(r.cumulative.withCurrent!);
		expect(headline(r.unweighted)).toBeCloseTo(r.unweighted.withCurrent!);
		expect(headline(r.ranked)).not.toBeCloseTo(r.ranked.finished!);
	});

	it('falls back to the finished figure and is null with nothing graded', () => {
		expect(headline({ finished: 3.2, withCurrent: null })).toBe(3.2);
		expect(headline({ finished: null, withCurrent: null })).toBeNull();
	});
});

describe('level overrides pinned to school years', () => {
	const years = { 'DIGITAL ELECTRONICS': ['2025-2026'] };

	it('applies an unpinned override in every year', () => {
		expect(overrideApplies('ENGINEERING SCIENCE', '2019-2020', years)).toBe(true);
	});

	it(
		'applies a pinned override only in the years it was checked for, since a course code can be reused',
		() => {
			expect(overrideApplies('DIGITAL ELECTRONICS', '2025-2026', years)).toBe(true);
			expect(overrideApplies('DIGITAL ELECTRONICS', '2026-2027', years)).toBe(false);
		}
	);

	it('applies everywhere when the year is not known', () => {
		expect(overrideApplies('DIGITAL ELECTRONICS', undefined, years)).toBe(true);
	});
});

describe('legacy transcript (class of 2029 student report)', () => {
	const ms = (schoolYear: string, name: string, percent: number, credit: number): GpaCourse => ({ name, percent, credit, school: 'Haggard Middle School', schoolYear });
	const hs = (name: string, percent: number, credit: number): GpaCourse => ({ name, percent, credit, school: 'Plano West Senior High', schoolYear: '2025-2026' });
	const prior: GpaCourse[] = [
		ms('2023-2024', 'SPAN 1', 95, 0.5),
		ms('2024-2025', 'SPAN 1', 95, 0.25),
		ms('2024-2025', 'SPAN 1', 98, 0.25),
		ms('2024-2025', 'ALG 1 H', 90, 0.5),
		ms('2024-2025', 'ALG 1 H', 96, 0.5),
		ms('2024-2025', 'HLTHED1', 99, 0.5),
		hs('ENG 1 H', 95, 0.5),
		hs('ENG 1 H', 96, 0.5),
		hs('COMMAPP DC', 99, 0.5),
		hs('GEOM H', 96, 0.5),
		hs('GEOM H', 98, 0.5),
		hs('BIO H', 96, 0.5),
		hs('BIO H', 93, 0.5),
		hs('AP HUMAN GEOGRAPHY', 91, 0.5),
		hs('AP HUMAN GEOGRAPHY', 91, 0.5),
		hs('LIFEFIT', 100, 0.5),
		hs('LIFEFIT', 100, 0.5),
		hs('ART 1', 100, 0.5),
		hs('ART 1', 100, 0.5),
		hs('CLGTRN DC', 100, 1)
	];

	it('counts middle school health, which carries high school credit', () => {
		expect(countsInGpa({ name: 'HLTHED1', school: 'Haggard Middle School' }, CFG)).toBe(true);
	});

	it('reproduces the transcript cumulative weighted 4.32 once credits are known', () => {
		const r = computeGpaReport([], prior, CFG);
		expect(r.cumulative.finished).toBeCloseTo(4.315, 9);
		expect(roundGpa(r.cumulative.finished!)).toBe(4.32);
	});
});

describe('gpa system by class year', () => {
	const c = (name: string, percent: number): GpaCourse => ({ name, percent, credit: 0.5 });
	it('picks the legacy rules before the class of 2030 and the new ones from it', () => {
		expect(gpaConfigFor(2029)).toBe(CFG);
		expect(gpaConfigFor(2030)).toBe(PLANO_GPA_CONFIG_2030);
		expect(gpaConfigFor(null)).toBe(CFG);
	});
	it('lets a student pick the system when the detected class year is wrong (student report)', () => {
		expect(gpaConfigFor(applyGpaRules(2029, 'post-2030'))).toBe(PLANO_GPA_CONFIG_2030);
		expect(gpaConfigFor(applyGpaRules(null, 'post-2030'))).toBe(PLANO_GPA_CONFIG_2030);
		expect(applyGpaRules(2031, 'post-2030')).toBe(2031);
		expect(gpaConfigFor(applyGpaRules(2031, 'pre-2030'))).toBe(CFG);
		expect(applyGpaRules(2028, 'pre-2030')).toBe(2028);
		expect(applyGpaRules(null, 'auto')).toBeNull();
		expect(applyGpaRules(2029, 'auto')).toBe(2029);
	});
	it('only accepts the three rule choices', () => {
		expect(isGpaRules('post-2030')).toBe(true);
		expect(isGpaRules('2030')).toBe(false);
		expect(isGpaRules(null)).toBe(false);
	});
	it('counts online and elective initial credit classes only in the new system', () => {
		expect(countsInGpa({ name: 'HEALTH ONLINE' }, CFG)).toBe(false);
		expect(countsInGpa({ name: 'ELEC INIT CRED' }, CFG)).toBe(false);
		expect(countsInGpa({ name: 'HEALTH ONLINE' }, PLANO_GPA_CONFIG_2030)).toBe(true);
		expect(countsInGpa({ name: 'ELEC INIT CRED' }, PLANO_GPA_CONFIG_2030)).toBe(true);
		expect(countsInGpa({ name: 'ADVISORY' }, PLANO_GPA_CONFIG_2030)).toBe(false);
	});
	it('counts high school languages in both systems, but never for the new rank', () => {
		for (const name of ['SPANISH II', 'AP SPANISH LANGUAGE', 'FRENCH III PAP', 'GERMAN I', 'ASL 1', 'LATIN II H', 'MANDARIN CHINESE III', 'AP SPANISH LITERATURE']) {
			expect(countsInGpa({ name }, PLANO_GPA_CONFIG_2030)).toBe(true);
			expect(PLANO_GPA_CONFIG_2030.countsForRank(name), name).toBe(false);
			expect(countsInGpa({ name }, CFG)).toBe(true);
		}
		for (const name of ['ENGLISH III AP LANGUAGE', 'LANGUAGE ARTS 9', 'LATIN AMERICAN HISTORY']) {
			expect(countsInGpa({ name }, PLANO_GPA_CONFIG_2030)).toBe(true);
		}
		expect(PLANO_GPA_CONFIG_2030.countsForRank('LATIN AMERICAN HISTORY')).toBe(true);
	});
	it('counts only algebra 1 and geometry from middle school in the new system', () => {
		const at = (name: string) => countsInGpa({ name, school: 'Haggard Middle School', schoolYear: '2025-2026' }, PLANO_GPA_CONFIG_2030);
		for (const n of ['MR 8 H GEOM', 'GT MATH 7 H ALG 1', 'ALGEBRA I H', 'PRE-AP ALGEBRA 1', 'GEOMETRY']) expect(at(n), n).toBe(true);
		for (const n of ['ALG 2 H', 'ALGEBRA II', 'ALG2', 'PRE-ALGEBRA', 'PRE ALG 8', 'SPANISH 1 H', 'ART 8 HS CRED', 'SCI 8 H', 'CALCULUS', 'HEALTH ONLINE']) expect(at(n), n).toBe(false);
		expect(countsInGpa({ name: 'ART 8 HS CRED', school: 'Haggard Middle School' }, CFG)).toBe(true);
		expect(countsInGpa({ name: 'ALG 2 H', school: 'Example High' }, PLANO_GPA_CONFIG_2030)).toBe(true);
	});
	it('counts a cbe from 2026-27 on in the new system, wherever it was taken, and never in the legacy one', () => {
		for (const name of ['CBE ALGEBRA 1', 'WORLD HISTORY CREDIT BY EXAM']) {
			for (const school of ['Haggard Middle School', 'Example High']) {
				expect(countsInGpa({ name, school, schoolYear: '2025-2026' }, PLANO_GPA_CONFIG_2030)).toBe(false);
				expect(countsInGpa({ name, school, schoolYear: '2026-2027' }, PLANO_GPA_CONFIG_2030)).toBe(true);
			}
			expect(countsInGpa({ name }, PLANO_GPA_CONFIG_2030)).toBe(true);
		}
		expect(countsInGpa({ name: 'CBE ALGEBRA 1', schoolYear: '2026-2027' }, CFG)).toBe(false);
	});
	it('holds a middle schooler to the middle school rule on classes with no school, not on prior rows', () => {
		const cfg = gpaConfigFor(2031, 8);
		expect(gpaConfigFor(2031, 8)).toBe(cfg);
		expect(countsInGpa({ name: 'SCI 8 H' }, cfg)).toBe(false);
		expect(countsInGpa({ name: 'MR 8 H GEOM' }, cfg)).toBe(true);
		expect(countsInGpa({ name: 'CBE WORLD HISTORY' }, cfg)).toBe(true);
		expect(countsInGpa({ name: 'BIO 1 H', school: 'Example High', schoolYear: '2025-2026' }, cfg)).toBe(true);
		expect(gpaConfigFor(2030, 9)).toBe(PLANO_GPA_CONFIG_2030);
		expect(gpaConfigFor(2030, null)).toBe(PLANO_GPA_CONFIG_2030);
		expect(gpaConfigFor(2029, 8)).toBe(CFG);
	});
	it('averages a spanish semester into the new cumulative and the legacy one, not the new rank', () => {
		const rows = [c('SPANISH II H', 100), c('ALGEBRA II', 80)];
		const r = computeGpaReport(rows, [], PLANO_GPA_CONFIG_2030);
		expect(r.cumulative.withCurrent).toBeCloseTo((4.5 + 3) / 2, 10);
		expect(r.ranked.withCurrent).toBe(3);
		expect(computeGpaReport(rows, [], CFG).cumulative.withCurrent).toBeCloseTo((4.5 + 3) / 2, 10);
	});
	it('ranks on the best 8 semesters of each subject averaged together', () => {
		// ten english semesters, the two lowest 70s fall out; one math semester at 90
		const eng = Array.from({ length: 8 }, () => c('ENGLISH I', 100)).concat([c('ENGLISH I', 70), c('ENGLISH I', 70)]);
		const r = computeGpaReport([...eng, c('ALGEBRA I', 90)], [], PLANO_GPA_CONFIG_2030);
		expect(r.ranked.withCurrent).toBeCloseTo((8 * 4 + 3.6) / 9, 10);
		// legacy keeps every semester
		const old = computeGpaReport([...eng, c('ALGEBRA I', 90)], [], CFG);
		expect(old.ranked.withCurrent).toBeCloseTo((8 * 4 + 2 * 2 + 3.6) / 11, 10);
	});
	it('takes two equal top semesters from one subject like two 5.0s in ap precalculus', () => {
		const r = computeGpaReport([c('AP PRECALCULUS', 97), c('AP PRECALCULUS', 97), c('ALGEBRA II', 80)], [], PLANO_GPA_CONFIG_2030);
		expect(r.ranked.withCurrent).toBeCloseTo((5 + 5 + 3) / 3, 10);
	});
});
