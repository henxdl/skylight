// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import type { DatedItem } from '../grades/history.js';
import type { CategoryWeightInput } from '../grades/calc.js';
import type { AttendanceData } from '../skyward/parse/attendance.js';
import type { AcademicHistory } from '../skyward/parse/academic-history.js';
import type { Schedule } from '../skyward/parse/schedule.js';

// everything the ui needs as plain json; server builds this once per sync, browser does the rest locally
export interface SnapshotAssignment extends DatedItem {
	name: string;
}

export interface SnapshotPeriod {
	period: string;
	term: string;
	termStart: string | null;
	termEnd: string | null;
	skywardPercent: number | null;
	assignments: SnapshotAssignment[];
	weights: CategoryWeightInput[] | null;
	// older rev gets re-read even if the grade looks unchanged; absent on snapshots saved before this existed
	parseRev?: number;
}

export interface SnapshotCourse {
	id: string;
	code: string;
	name: string;
	teacher: string;
	schedule: string;
	missingAssignments: number | null;
	// includes derived S1/S2/FIN alongside the nine-weeks
	grid: Record<string, { raw: string; percent: number | null }>;
	// only for nine-weeks that have grades
	periods: Record<string, SnapshotPeriod>;
}

export interface SnapshotProfile {
	firstName: string;
	lastName: string;
	photo: string | null;
	// an old rev gets refetched next sync; absent on snapshots saved before this existed
	photoRev?: number;
}

export interface Snapshot {
	version: 3;
	fetchedAt: string;
	districtId: string;
	gridPeriods: string[];
	courses: SnapshotCourse[];
	// null if skyward couldn't be read, grades never depend on these
	attendance: AttendanceData | null;
	schedule: Schedule | null;
	academicHistory: AcademicHistory | null;
	// from skyward's student information card, the gpa system falls back to counting history years without it
	gradeLevel?: number;
	// set when the budget ran out before every grade was read; never diffed for changes
	incomplete?: true;
	profile?: SnapshotProfile;
}

export type SyncProgress =
	| { stage: 'auth' }
	| { stage: 'grid' }
	| { stage: 'attendance' }
	| { stage: 'schedule' }
	| { stage: 'history' }
	// client-side only: another run finishing a sync that didn't fit in one
	| { stage: 'more'; run: number; of: number }
	| { stage: 'course'; done: number; total: number; label: string };
