// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { ATTENDANCE_EXEMPTION_CONFIG, classAttendanceSummaries, countsAgainstExemption, isTardy, type AttendanceExemptionConfig } from './exemption.js';
import type { AttendanceData, AttendanceDay } from '../skyward/parse/attendance.js';
import type { SnapshotCourse } from '../snapshot/types.js';

const course = (name: string, schedule: string, periods: SnapshotCourse['periods'] = {}): SnapshotCourse => ({
	id: name, code: name, name, teacher: 'T', schedule, missingAssignments: 0, grid: {}, periods
});

// labels as the grade grid shows them
const COURSES: SnapshotCourse[] = [
	course('MATH', 'Period 2 - Year'),
	course('OFFICE AIDE - L', 'Period 0 - Year'),
	course('ENGLISH 2', 'Period 3 - Year')
];

function day(id: string, date: string, weekday: string, marks: AttendanceDay['marks']): AttendanceDay {
	return { id, date, weekday, marks };
}

const ATTENDANCE: AttendanceData = {
	days: [
		day('900', '2026-09-17', 'Thursday', [{ period: '2', code: 'O', type: 'O', reason: null }]),
		day('901', '2026-09-24', 'Thursday', [{ period: '2', code: 'TU', type: 'TU', reason: null }]),
		day('902', '2026-08-18', 'Tuesday', [{ period: '0', code: 'AID - DR', type: 'AID', reason: 'DR' }]),
		day('903', '2026-09-01', 'Tuesday', [{ period: '5', code: 'OC', type: 'OC', reason: null }])
	],
	totals: { daysAbsent: null, daysExcused: null, daysUnexcused: null, daysOther: null, tardies: null },
	legend: {
		types: { O: 'Other', TU: 'Tardy Unexcused', AID: 'Aide absence', OC: 'Other class' },
		reasons: { DR: 'Doctor' }
	}
};

describe('classAttendanceSummaries', () => {
	const rows = classAttendanceSummaries(ATTENDANCE, COURSES);

	it('matches each mark to the class whose grid label has its period', () => {
		expect(rows.map((r) => r.course).sort()).toEqual(['ENGLISH 2', 'MATH', 'OFFICE AIDE - L']);
	});

	it('leaves out marks that fall on a period no class label names', () => {
		expect(rows).toHaveLength(3);
	});

	it('seeds a row for every covered class from the grid, even with zero recorded absences', () => {
		const english = rows.find((r) => r.course === 'ENGLISH 2')!;
		expect(english).toBeDefined();
		expect(english.covered).toBe(true);
		expect(english).toMatchObject({ absences: 0, tardies: 0, exempt: true, periods: ['3'] });
	});

	it('counts a tardy separately from an absence', () => {
		const math = rows.find((r) => r.course === 'MATH')!;
		expect(math.absences).toBe(1);
		expect(math.tardies).toBe(1);
	});

	it('flags whether this class is covered by the rule (AP-level, math, or English)', () => {
		const math = rows.find((r) => r.course === 'MATH')!;
		const aide = rows.find((r) => r.course === 'OFFICE AIDE - L')!;
		expect(math.covered).toBe(true);
		expect(aide.covered).toBe(false);
	});

	it('flags a class as not exempt once its absences exceed the configured threshold', () => {
		const lowThreshold: AttendanceExemptionConfig = { ...ATTENDANCE_EXEMPTION_CONFIG, absenceThreshold: 0 };
		const flagged = classAttendanceSummaries(ATTENDANCE, COURSES, lowThreshold);
		expect(flagged.find((r) => r.course === 'MATH')!.exempt).toBe(false);

		const highThreshold: AttendanceExemptionConfig = { ...ATTENDANCE_EXEMPTION_CONFIG, absenceThreshold: 1 };
		const clear = classAttendanceSummaries(ATTENDANCE, COURSES, highThreshold);
		expect(clear.find((r) => r.course === 'MATH')!.exempt).toBe(true);
	});

	it('reads excused/unexcused off whatever the legend text actually says, and falls back to unspecified', () => {
		const math = rows.find((r) => r.course === 'MATH')!;
		expect(math).toMatchObject({ excusedAbsences: 0, unexcusedAbsences: 0, unspecifiedAbsences: 1 });
	});

	it('leaves out marks from an earlier school year once one is given', () => {
		const spanning: AttendanceData = {
			...ATTENDANCE,
			days: [
				...ATTENDANCE.days,
				day('800', '2026-05-14', 'Thursday', [{ period: '2', code: 'O', type: 'O', reason: null }])
			]
		};
		const mathOf = (all: ReturnType<typeof classAttendanceSummaries>) => all.find((r) => r.course === 'MATH')!;
		expect(mathOf(classAttendanceSummaries(spanning, COURSES)).absences).toBe(2);
		expect(mathOf(classAttendanceSummaries(spanning, COURSES, ATTENDANCE_EXEMPTION_CONFIG, '2026-2027')).absences).toBe(1);
	});

	it('returns nothing when no class label carries a period to match against', () => {
		expect(classAttendanceSummaries(ATTENDANCE, [])).toEqual([]);
		expect(classAttendanceSummaries(ATTENDANCE, [course('MATH', '')])).toEqual([]);
	});

	it('picks between an S1 and an S2 class on the same period by date, and skips a class that is not running', () => {
		const nw3 = { period: 'NW3', term: 'NW3', termStart: '2027-01-06', termEnd: '2027-03-12', skywardPercent: null, assignments: [], weights: null };
		const split = [course('ART', 'Period 4 - S1'), course('AP PHYSICS 1', 'Period 4 - S2', { NW3: nw3 }), course('CHEM', 'Period 5 - S2')];
		const marks: AttendanceData = {
			...ATTENDANCE,
			days: [
				day('1', '2026-10-01', 'Thursday', [{ period: '4', code: 'O', type: 'O', reason: null }, { period: '5', code: 'O', type: 'O', reason: null }]),
				day('2', '2027-01-04', 'Monday', [{ period: '4', code: 'O', type: 'O', reason: null }]),
				day('3', '2027-01-07', 'Thursday', [{ period: '04', code: 'O', type: 'O', reason: null }])
			]
		};
		const rows = classAttendanceSummaries(marks, split);
		// jan 4 is before the S2 nine-weeks starts, so it's still ART's
		expect(rows.find((r) => r.course === 'ART')!.absences).toBe(2);
		expect(rows.find((r) => r.course === 'AP PHYSICS 1')).toMatchObject({ absences: 1, periods: ['4'] });
		expect(rows.find((r) => r.course === 'CHEM')).toBeUndefined();
	});

	it("doesn't count board-approved competitions, on-campus business, or a doctor's note against exemption", () => {
		// BC and ADN land on MATH on top of its one real (type 'O') absence
		const marked: AttendanceData = {
			...ATTENDANCE,
			days: [
				...ATTENDANCE.days,
				day('904', '2026-10-01', 'Thursday', [
					{ period: '2', code: 'BC', type: 'BC', reason: null }
				]),
				day('905', '2026-10-08', 'Thursday', [
					{ period: '2', code: 'ADN - DR', type: 'ADN', reason: 'DR' }
				])
			],
			legend: {
				...ATTENDANCE.legend,
				types: {
					...ATTENDANCE.legend.types,
					BC: 'Board Approved Competition',
					ADN: 'Dr Note-late arrive'
				}
			}
		};
		const rows = classAttendanceSummaries(marked, COURSES);
		expect(rows.find((r) => r.course === 'MATH')!.absences).toBe(1);
		expect(rows.find((r) => r.course === 'OFFICE AIDE - L')!.absences).toBe(0);
	});

	it('does not count athletics, whether it is the type or the reason', () => {
		const marked: AttendanceData = {
			...ATTENDANCE,
			days: [
				...ATTENDANCE.days,
				day('906', '2026-10-15', 'Thursday', [{ period: '2', code: 'ATH', type: 'ATH', reason: null }]),
				day('907', '2026-10-16', 'Friday', [{ period: '2', code: 'O - ATH', type: 'O', reason: 'ATH' }])
			]
		};
		expect(classAttendanceSummaries(marked, COURSES).find((r) => r.course === 'MATH')!.absences).toBe(1);
	});
});

describe('tardies without a legend', () => {
	const t = { period: '2', code: 'T', type: 'T', reason: null };
	const none = { types: {}, reasons: {} };
	const att = (legend: AttendanceData['legend']): AttendanceData => ({ ...ATTENDANCE, days: [day('950', '2026-10-05', 'Monday', [t])], legend });
	const math = (legend: AttendanceData['legend']) => classAttendanceSummaries(att(legend), COURSES).find((r) => r.course === 'MATH')!;

	it('counts T as a tardy, not an absence, when skyward sent no legend', () => {
		expect(math(none)).toMatchObject({ absences: 0, tardies: 1 });
		expect(isTardy(t, null)).toBe(true);
	});

	it('counts it the same with one', () => {
		expect(math({ types: { T: 'Tardy' }, reasons: {} })).toMatchObject({ absences: 0, tardies: 1 });
	});

	it('trusts the legend over the district table', () => {
		expect(isTardy(t, { types: { T: 'Testing' }, reasons: {} })).toBe(false);
	});

	it("does not call a doctor's note late arrival a tardy", () => {
		expect(isTardy({ ...t, code: 'ADN', type: 'ADN' }, none)).toBe(false);
		expect(isTardy({ ...t, code: 'TDY', type: 'TDY' }, { types: { TDY: 'Tardy' }, reasons: {} })).toBe(true);
	});
});

describe('field trips', () => {
	const m = (reason: string | null) => ({ period: '2', code: `O - ${reason}`, type: 'O', reason });
	const legend = { types: { O: 'Other' }, reasons: { FT: 'Field Trip', X1: 'Class field trip day', SOFT: 'Soft launch', LEFT: 'Left early' } };

	it('does not count an FT reason or a field trip reason description', () => {
		expect(countsAgainstExemption(m('FT'))).toBe(false);
		expect(countsAgainstExemption(m('ft'))).toBe(false);
		expect(countsAgainstExemption({ period: '2', code: 'FT', type: 'FT', reason: null })).toBe(false);
		expect(countsAgainstExemption(m('X1'), ATTENDANCE_EXEMPTION_CONFIG, legend)).toBe(false);
	});

	it('does not match words that merely contain the letters', () => {
		expect(countsAgainstExemption(m('SOFT'), ATTENDANCE_EXEMPTION_CONFIG, legend)).toBe(true);
		expect(countsAgainstExemption(m('LEFT'), ATTENDANCE_EXEMPTION_CONFIG, legend)).toBe(true);
	});

	it('leaves a field trip absence out of the class tally', () => {
		const marked: AttendanceData = {
			...ATTENDANCE,
			days: [...ATTENDANCE.days, day('908', '2026-10-20', 'Tuesday', [{ period: '2', code: 'O - FT', type: 'O', reason: 'FT' }])]
		};
		expect(classAttendanceSummaries(marked, COURSES).find((r) => r.course === 'MATH')!.absences).toBe(1);
	});
});

describe('countsAgainstExemption', () => {
	const m = (type: string, reason: string | null) => ({ period: '1', code: type, type, reason });

	it('matches excluded codes in either field, case-insensitively', () => {
		expect(countsAgainstExemption(m('ath', null))).toBe(false);
		expect(countsAgainstExemption(m('A', 'ATH'))).toBe(false);
		expect(countsAgainstExemption(m('A', 'DR'))).toBe(true);
	});

	it('follows a custom table', () => {
		const cfg: AttendanceExemptionConfig = { ...ATTENDANCE_EXEMPTION_CONFIG, excludedTypes: new Set(['ZZ']) };
		expect(countsAgainstExemption(m('ZZ', null), cfg)).toBe(false);
		expect(countsAgainstExemption(m('ATH', null), cfg)).toBe(true);
	});
});
