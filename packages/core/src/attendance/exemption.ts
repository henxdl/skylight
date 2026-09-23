// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { ENGLISH_SUBJECT, MATH_SUBJECT, PLANO_GPA_CONFIG } from '../grades/gpa.config.js';
import type { AttendanceData, AttendanceLegend, AttendanceMark } from '../skyward/parse/attendance.js';
import { schoolYearOf } from '../snapshot/gpa-inputs.js';
import { entriesOn, weekdayRotationCode, type Schedule } from '../skyward/parse/schedule.js';

// district exam-exemption risk tracker, tracked year-to-date since skyward's grid has no semester split
export interface AttendanceExemptionConfig {
	absenceThreshold: number;
	covered(courseName: string): boolean;
	// skyward logs these as marks but they do not count toward exemption
	excludedTypes: Set<string>;
}

export const ATTENDANCE_EXEMPTION_CONFIG: AttendanceExemptionConfig = {
	absenceThreshold: 7,
	covered: (name) =>
		PLANO_GPA_CONFIG.classify(name) === 'ap' ||
		MATH_SUBJECT.test(name.toUpperCase()) ||
		ENGLISH_SUBJECT.test(name.toUpperCase()),
	excludedTypes: new Set(['BC', 'OC', 'ADN', 'AID'])
};

export interface ClassAttendanceSummary {
	course: string;
	periods: string[];
	absences: number;
	excusedAbsences: number;
	unexcusedAbsences: number;
	unspecifiedAbsences: number;
	tardies: number;
	covered: boolean;
	exempt: boolean;
}

function isTardyMark(mark: AttendanceMark, legend: AttendanceLegend): boolean {
	return /tardy/i.test(legend.types[mark.type] ?? mark.type);
}

export function excusalOf(
	mark: AttendanceMark,
	legend: AttendanceLegend
): 'excused' | 'unexcused' | 'unspecified' {
	const text = `${legend.types[mark.type] ?? ''} ${(mark.reason && legend.reasons[mark.reason]) || ''}`;
	if (/unexcused/i.test(text)) return 'unexcused';
	if (/excused/i.test(text)) return 'excused';
	return 'unspecified';
}

function courseAt(schedule: Schedule, date: string, period: string): string | null {
	const day = weekdayRotationCode(date);
	if (!day) return null;
	return entriesOn(schedule, day, date).find((e) => e.period === period)?.course ?? null;
}

// rows are seeded from the schedule so a perfect-attendance class still shows up as exempt
export function classAttendanceSummaries(
	attendance: AttendanceData,
	schedule: Schedule | null,
	config: AttendanceExemptionConfig = ATTENDANCE_EXEMPTION_CONFIG,
	// only marks from this school year count, so last year's absences don't carry over
	schoolYear?: string
): ClassAttendanceSummary[] {
	interface Bucket {
		periods: Set<string>;
		absences: number;
		excused: number;
		unexcused: number;
		unspecified: number;
		tardies: number;
	}
	const byCourse = new Map<string, Bucket>();
	const bucketFor = (course: string): Bucket => {
		let bucket = byCourse.get(course);
		if (!bucket) {
			bucket = { periods: new Set(), absences: 0, excused: 0, unexcused: 0, unspecified: 0, tardies: 0 };
			byCourse.set(course, bucket);
		}
		return bucket;
	};
	if (schedule) {
		for (const entry of schedule.entries) {
			if (!config.covered(entry.course)) continue;
			bucketFor(entry.course).periods.add(entry.period);
		}
		for (const day of attendance.days) {
			if (schoolYear && schoolYearOf(day.date) !== schoolYear) continue;
			for (const mark of day.marks) {
				const course = courseAt(schedule, day.date, mark.period);
				if (!course) continue;
				const bucket = bucketFor(course);
				bucket.periods.add(mark.period);
				if (isTardyMark(mark, attendance.legend)) {
					bucket.tardies++;
					continue;
				}
				if (config.excludedTypes.has(mark.type.toUpperCase())) continue;
				bucket.absences++;
				const kind = excusalOf(mark, attendance.legend);
				if (kind === 'excused') bucket.excused++;
				else if (kind === 'unexcused') bucket.unexcused++;
				else bucket.unspecified++;
			}
		}
	}
	return [...byCourse.entries()]
		.map(
			([course, b]): ClassAttendanceSummary => ({
				course,
				periods: [...b.periods].sort((a, c) => Number(a) - Number(c)),
				absences: b.absences,
				excusedAbsences: b.excused,
				unexcusedAbsences: b.unexcused,
				unspecifiedAbsences: b.unspecified,
				tardies: b.tardies,
				covered: config.covered(course),
				exempt: b.absences <= config.absenceThreshold
			})
		)
		.sort((a, c) => c.absences - a.absences || a.course.localeCompare(c.course));
}
