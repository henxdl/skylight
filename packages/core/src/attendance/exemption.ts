// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { ENGLISH_SUBJECT, MATH_SUBJECT, PLANO_GPA_CONFIG } from '../grades/gpa.config.js';
import { PLANO_PERIOD_RULES } from '../grades/periods.js';
import { DEFAULT_DISTRICT } from '../skyward/districts/plano.js';
import type { DistrictConfig } from '../skyward/districts/types.js';
import type { AttendanceData, AttendanceLegend, AttendanceMark } from '../skyward/parse/attendance.js';
import { labelSemester, normPeriod, periodOf } from '../skyward/parse/class-label.js';
import { schoolYearOf } from '../snapshot/gpa-inputs.js';
import { termDates } from '../snapshot/list-merge.js';
import type { SnapshotCourse } from '../snapshot/types.js';
import { codeMeaning } from './codes.js';

// district exam-exemption risk tracker, tracked year-to-date since skyward's grid has no semester split
export interface AttendanceExemptionConfig {
	absenceThreshold: number;
	covered(courseName: string): boolean;
	// skyward logs these as marks but they do not count toward exemption, type or reason
	excludedTypes: Set<string>;
	// matched against the reason code and its legend text, as whole words
	excludedReason: RegExp;
}

export const ATTENDANCE_EXEMPTION_CONFIG: AttendanceExemptionConfig = {
	absenceThreshold: 5,
	covered: (name) =>
		PLANO_GPA_CONFIG.classify(name) === 'ap' ||
		MATH_SUBJECT.test(name.toUpperCase()) ||
		ENGLISH_SUBJECT.test(name.toUpperCase()),
	excludedTypes: new Set(['ATH', 'BC', 'OC', 'ADN', 'AID', 'FT']),
	excludedReason: /\b(ft|field trip)\b/i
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

// the legend request is skipped when the district table names every code on screen
function describe(code: string | null, tbl: Readonly<Record<string, string>> | undefined, district: DistrictConfig): string {
	if (!code) return '';
	return (tbl && Object.keys(tbl).length > 0 ? tbl[code] : district.attendanceCodes[code]) ?? '';
}

export function countsAgainstExemption(
	mark: AttendanceMark,
	config: AttendanceExemptionConfig = ATTENDANCE_EXEMPTION_CONFIG,
	legend?: AttendanceLegend,
	district: DistrictConfig = DEFAULT_DISTRICT
): boolean {
	if ([mark.type, mark.reason].some((c) => c && config.excludedTypes.has(c.toUpperCase()))) return false;
	const text = `${mark.reason ?? ''} ${describe(mark.reason, legend?.reasons, district)}`;
	return !config.excludedReason.test(text);
}

export function isTardy(mark: AttendanceMark, legend: AttendanceLegend | null, district: DistrictConfig = DEFAULT_DISTRICT): boolean {
	return /tardy/i.test(codeMeaning(mark.type, legend, district) ?? mark.type);
}

export function excusalOf(
	mark: AttendanceMark,
	legend: AttendanceLegend,
	district: DistrictConfig = DEFAULT_DISTRICT
): 'excused' | 'unexcused' | 'unspecified' {
	const text = `${describe(mark.type, legend.types, district)} ${describe(mark.reason, legend.reasons, district)}`;
	if (/unexcused/i.test(text)) return 'unexcused';
	if (/excused/i.test(text)) return 'excused';
	return 'unspecified';
}

// S2 starts with its first nine-weeks once a bucket read has dated it, january until then
function semesterOn(date: string, s2Start: string | null): 'S1' | 'S2' {
	if (s2Start) return date >= s2Start ? 'S2' : 'S1';
	return Number(date.slice(5, 7)) >= 8 ? 'S1' : 'S2';
}

// rows are seeded from the grid's classes so a perfect-attendance class still shows up as exempt
export function classAttendanceSummaries(
	attendance: AttendanceData,
	courses: readonly SnapshotCourse[],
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
	const byPeriod = new Map<string, { name: string; sem: 'S1' | 'S2' | null }[]>();
	for (const c of courses) {
		const p = periodOf(c.schedule);
		if (!p) continue;
		const list = byPeriod.get(p) ?? [];
		list.push({ name: c.name, sem: labelSemester(c.schedule) });
		byPeriod.set(p, list);
		if (config.covered(c.name)) bucketFor(c.name).periods.add(p);
	}
	const firstS2 = PLANO_PERIOD_RULES.derived.find((d) => d.id === 'S2')?.average[0];
	const s2Start = (firstS2 && termDates(courses).get(firstS2)?.start) || null;
	// one period can hold an S1 class and a different S2 one, the label's semester picks between them;
	// a mark in the other half of the year doesn't land on a class that wasn't running then
	const courseAt = (date: string, period: string): string | null => {
		const sem = semesterOn(date, s2Start);
		const list = byPeriod.get(period) ?? [];
		return (list.find((c) => c.sem === sem) ?? list.find((c) => c.sem === null))?.name ?? null;
	};
	for (const day of attendance.days) {
		if (schoolYear && schoolYearOf(day.date) !== schoolYear) continue;
		for (const mark of day.marks) {
			const period = normPeriod(mark.period);
			const course = courseAt(day.date, period);
			if (!course) continue;
			const bucket = bucketFor(course);
			bucket.periods.add(period);
			if (isTardy(mark, attendance.legend)) {
				bucket.tardies++;
				continue;
			}
			if (!countsAgainstExemption(mark, config, attendance.legend)) continue;
			bucket.absences++;
			const kind = excusalOf(mark, attendance.legend);
			if (kind === 'excused') bucket.excused++;
			else if (kind === 'unexcused') bucket.unexcused++;
			else bucket.unspecified++;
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
