// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
// dual credit has no nine weeks in skyward, its grade comes from canvas and is typed in per semester or per nine weeks
import { isDualCredit, type AddedCourse, type AddedNw, type SnapshotCourse } from '@skylight/core';
import { courseGrade, prettyCourse, SEMESTER_COLUMNS, type Semester } from './derive';
import { app } from './state.svelte';

const sameName = (s: string): string => s.trim().replace(/\s+/g, ' ').toUpperCase();

export const isDc = (c: SnapshotCourse): boolean => isDualCredit(c.name);

function dcEntry(c: SnapshotCourse, added: readonly AddedCourse[]): AddedCourse | null {
	const n = sameName(c.name);
	return added.find((x) => sameName(x.label) === n) ?? null;
}

export type DcPeriod = Semester | AddedNw;

const semOf = (p: AddedNw): Semester => (p === 'NW1' || p === 'NW2' ? 'S1' : 'S2');
const isSem = (p: DcPeriod): p is Semester => p === 'S1' || p === 'S2';

// once the student has an entry the gpa page counts only that, so it wins here too
export function dcGrade(c: SnapshotCourse, p: DcPeriod, added: readonly AddedCourse[]): number | null {
	const x = dcEntry(c, added);
	if (x) return isSem(p) ? x[p] : (x.nw?.[p] ?? null);
	return courseGrade(c, p) ?? c.grid[p]?.percent ?? null;
}

// the semester is stored too, as the mean of its nine weeks, so the gpa page needs no special case
function patchFor(x: AddedCourse | null, p: DcPeriod, v: number | null): Partial<Omit<AddedCourse, 'id'>> {
	const nw = { ...x?.nw };
	if (isSem(p)) {
		for (const k of SEMESTER_COLUMNS[p].nw as AddedNw[]) delete nw[k];
		return p === 'S1' ? { S1: v, nw } : { S2: v, nw };
	}
	if (v == null) delete nw[p];
	else nw[p] = v;
	const sem = semOf(p);
	const got = (SEMESTER_COLUMNS[sem].nw as AddedNw[]).map((k) => nw[k]).filter((g): g is number => g != null);
	const mean = got.length ? Math.round((got.reduce((a, g) => a + g, 0) / got.length) * 100) / 100 : null;
	return sem === 'S1' ? { S1: mean, nw } : { S2: mean, nw };
}

export function setDcGrade(c: SnapshotCourse, p: DcPeriod, v: number | null): boolean {
	const x = dcEntry(c, app.added);
	if (x) {
		app.editAdded(x.id, patchFor(x, p, v));
		return true;
	}
	if (v == null) return true;
	const id = app.addCourse({ label: prettyCourse(c.name), level: 'ap', S1: null, S2: null, ...patchFor(null, p, v) });
	return id != null;
}
