// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// the grade grid's class cell label, 'Period 3 - Year' or 'Period 5 - Sem', is the only schedule skylight reads

const PERIOD = /\bPer(?:iod)?\.?\s*([0-9]+[A-Z]?|[A-Z])\b/i;
const SEMESTER = /\bS(?:em(?:ester)?)?\s*([12])\b/i;

// so '03' from one screen and '3' from another compare equal
export const normPeriod = (p: string): string =>
	p
		.trim()
		.replace(/^0+(?=\d)/, '')
		.toUpperCase();

// 'Period 3 - Year' -> '3', 'Period 03A - S1' -> '3A'; null when the label names no period
export function periodOf(label: string): string | null {
	const m = PERIOD.exec(label);
	return m ? normPeriod(m[1]!) : null;
}

// only a numbered semester pins the class to half the year, a bare 'Sem' doesn't say which
export function labelSemester(label: string): 'S1' | 'S2' | null {
	const m = SEMESTER.exec(label.replace(PERIOD, ''));
	return m ? (`S${m[1]}` as 'S1' | 'S2') : null;
}
