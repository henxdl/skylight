import type { AttendanceData, AttendanceLegend, AttendanceMark } from '../skyward/parse/attendance.js';

// district exam-exemption risk tracker, tracked year-to-date since skyward's grid has no semester split
export interface AttendanceExemptionConfig {
	absenceThreshold: number;
	covered(courseName: string): boolean;
}

export const ATTENDANCE_EXEMPTION_CONFIG: AttendanceExemptionConfig = {
	absenceThreshold: 7,
	covered: () => true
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

function excusalOf(mark: AttendanceMark, legend: AttendanceLegend): 'excused' | 'unexcused' | 'unspecified' {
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

// overall count for now, every covered class gets the whole-year number
export function classAttendanceSummaries(
	attendance: AttendanceData,
	schedule: Schedule | null,
	config: AttendanceExemptionConfig = ATTENDANCE_EXEMPTION_CONFIG
): ClassAttendanceSummary[] {
	const marks = attendance.days.flatMap((d) => d.marks);
	const tardies = marks.filter((m) => isTardyMark(m, attendance.legend)).length;
	const absences = marks.length - tardies;
	return (schedule?.entries ?? [])
		.filter((e) => config.covered(e.course))
		.map(
			(e): ClassAttendanceSummary => ({
				course: e.course,
				periods: [e.period],
				absences,
				excusedAbsences: 0,
				unexcusedAbsences: 0,
				unspecifiedAbsences: absences,
				tardies,
				covered: true,
				exempt: absences <= config.absenceThreshold
			})
		);
}
