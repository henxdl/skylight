import type { DatedItem } from '../grades/history.js';
import type { CategoryWeightInput } from '../grades/calc.js';
import type { AcademicHistory } from '../skyward/parse/academic-history.js';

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
