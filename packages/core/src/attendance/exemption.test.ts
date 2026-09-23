// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { ATTENDANCE_EXEMPTION_CONFIG, classAttendanceSummaries, type AttendanceExemptionConfig } from './exemption.js';
import type { AttendanceData, AttendanceDay } from '../skyward/parse/attendance.js';
import type { Schedule } from '../skyward/parse/schedule.js';

const SCHEDULE: Schedule = {
	days: ['R', 'T'],
	periods: ['0', '2', '3'],
	entries: [
		{ day: 'R', period: '2', course: 'MATH', section: '1/A', teacher: 'A', room: '1', term: 'YR', startDate: null, endDate: null, adjusted: false },
		{ day: 'T', period: '0', course: 'OFFICE AIDE - L', section: '2/B', teacher: 'B', room: '2', term: 'YR', startDate: null, endDate: null, adjusted: false },
		{ day: 'R', period: '3', course: 'ENGLISH 2', section: '1/C', teacher: 'C', room: '3', term: 'YR', startDate: null, endDate: null, adjusted: false }
	]
};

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
	const rows = classAttendanceSummaries(ATTENDANCE, SCHEDULE);

	it('matches each mark to the course scheduled for its day and period', () => {
		expect(rows.map((r) => r.course).sort()).toEqual(['ENGLISH 2', 'MATH', 'OFFICE AIDE - L']);
	});

	it('leaves out marks that fall on a period with no matching schedule entry', () => {
		expect(rows).toHaveLength(3);
	});

	it('seeds a row for every covered course from the schedule, even with zero recorded absences', () => {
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
		const flagged = classAttendanceSummaries(ATTENDANCE, SCHEDULE, lowThreshold);
		expect(flagged.find((r) => r.course === 'MATH')!.exempt).toBe(false);

		const highThreshold: AttendanceExemptionConfig = { ...ATTENDANCE_EXEMPTION_CONFIG, absenceThreshold: 1 };
		const clear = classAttendanceSummaries(ATTENDANCE, SCHEDULE, highThreshold);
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
		expect(mathOf(classAttendanceSummaries(spanning, SCHEDULE)).absences).toBe(2);
		expect(mathOf(classAttendanceSummaries(spanning, SCHEDULE, ATTENDANCE_EXEMPTION_CONFIG, '2026-2027')).absences).toBe(1);
	});

	it('returns nothing when there is no schedule to match periods against', () => {
		expect(classAttendanceSummaries(ATTENDANCE, null)).toEqual([]);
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
		const rows = classAttendanceSummaries(marked, SCHEDULE);
		expect(rows.find((r) => r.course === 'MATH')!.absences).toBe(1);
		expect(rows.find((r) => r.course === 'OFFICE AIDE - L')!.absences).toBe(0);
	});
});
