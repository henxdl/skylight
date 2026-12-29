// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import type { DatedItem } from '../grades/history.js';
import type { CategoryWeightInput } from '../grades/calc.js';
import type { AttendanceData } from '../skyward/parse/attendance.js';
import type { AcademicHistory } from '../skyward/parse/academic-history.js';
import type { SkywardMessage } from '../skyward/parse/messages.js';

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
	// grid cell this copy was checked against and when (bucket read or list match); a copy kept past the budget
	// keeps its old readRaw so the next run sees the cell moved. absent on snapshots saved before this existed
	readRaw?: string;
	readAt?: string;
	// hash of the assignment list rows placed in this period when it was last checked
	listHash?: string;
	// ids that came from the list and not a bucket read, the only ones the list may take away again
	listIds?: string[];
	// built from the list alone for a nine-weeks whose grid cell is still blank, the bucket opens once it gets a link
	listOnly?: true;
}

export interface GridCell {
	raw: string;
	percent: number | null;
	// set when an exam's percent came from its panel
	readAt?: string;
}

export interface SnapshotCourse {
	id: string;
	code: string;
	name: string;
	teacher: string;
	// grid's class cell label, 'Period 3 - Year'; periodOf reads the period out of it
	schedule: string;
	missingAssignments: number | null;
	// includes derived S1/S2/FIN alongside the nine-weeks
	grid: Record<string, GridCell>;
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

// copies saved before the schedule screen was dropped still carry a `schedule` field, nothing reads it
export interface Snapshot {
	version: 3;
	fetchedAt: string;
	districtId: string;
	gridPeriods: string[];
	courses: SnapshotCourse[];
	// null if skyward couldn't be read, grades never depend on these
	attendance: AttendanceData | null;
	// last successful attendance read, it's refetched once this is ATTENDANCE_MAX_AGE_MS old
	attendanceAt?: string;
	messages?: SkywardMessage[];
	messagesAt?: string;
	messagesUnread?: number;
	academicHistory: AcademicHistory | null;
	// from skyward's student information card, the gpa system falls back to counting history years without it
	gradeLevel?: number;
	// set when the budget ran out before every grade was read; never diffed for changes
	incomplete?: true;
	profile?: SnapshotProfile;
	// last successful assignment list read, it's refetched once this is an hour old even if the grid is quiet
	listAt?: string;
	// first course whose bucket missed the budget, the next run starts its bucket reads there
	resumeFrom?: string;
}

export type SyncStage = 'auth' | 'grid' | 'attendance' | 'history' | 'course' | 'finish';

// counted in skyward requests, the unit every step of a sync is paid in
export interface SyncProgress {
	stage: SyncStage;
	done: number;
	// what this run plus the continuation runs it leaves behind should spend in all
	total: number;
	// false until the grid is read, total is a guess from the last snapshot before that
	planned: boolean;
	// the part of total - done still owed by the current stage, the rest is later stages
	left: number;
	label?: string;
	n?: number;
	of?: number;
}
