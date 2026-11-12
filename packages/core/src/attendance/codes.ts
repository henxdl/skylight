// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import type { DistrictConfig } from '../skyward/districts/types.js';
import type { AttendanceData, AttendanceLegend } from '../skyward/parse/attendance.js';

export function codeMeaning(code: string, legend: AttendanceLegend | null, district: DistrictConfig): string | null {
	return legend?.types[code] ?? legend?.reasons[code] ?? district.attendanceCodes[code] ?? null;
}

// short codes only, so nothing but a code ever reaches analytics
const CODE = /^[A-Za-z0-9]{1,8}$/;

const MAX_MEANING = 80;

// code=meaning for used codes the student's own legend explains
export function legendEntries(att: AttendanceData | null): string[] {
	if (!att) return [];
	const out = new Set<string>();
	for (const d of att.days)
		for (const m of d.marks)
			for (const c of [m.type, m.reason]) {
				if (!c || !CODE.test(c)) continue;
				const lab = (att.legend.types[c] ?? att.legend.reasons[c])?.trim().slice(0, MAX_MEANING);
				if (lab) out.add(`${c.toUpperCase()}=${lab}`);
			}
	return [...out].sort();
}

export function unknownCodes(att: AttendanceData | null, district: DistrictConfig): string[] {
	if (!att) return [];
	const out = new Set<string>();
	for (const d of att.days)
		for (const m of d.marks)
			for (const c of [m.type, m.reason])
				if (c && CODE.test(c) && codeMeaning(c, att.legend, district) == null) out.add(c.toUpperCase());
	return [...out].sort();
}
