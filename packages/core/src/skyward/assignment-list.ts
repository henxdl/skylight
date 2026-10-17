// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import type { DistrictConfig } from './districts/types.js';
import { fetchBrowse, findBrowseKeys, loadScreen } from './browse.js';
import { SkywardError } from './errors.js';
import type { HttpClient } from './http/client.js';
import {
	parseAssignmentRows,
	parseListFilter,
	type ListAssignment,
	type ListFilter
} from './parse/assignment-list.js';

// every assignment in every class from one screen, no student id or per-course drill-down needed

export interface AssignmentList {
	filter: ListFilter | null;
	items: ListAssignment[];
}

const ASSIGNMENT_LIST_SCREEN = '/Gradebook/StudentAssignment/StudentAccessAssignmentList';

// screen post + 302, past + upcoming browses. the missing browse is skipped, overdue work is already in past
export const ASSIGNMENT_LIST_COST = 4;

export async function fetchAssignmentList(
	http: HttpClient,
	district: DistrictConfig
): Promise<AssignmentList> {
	const page = await loadScreen(http, district, ASSIGNMENT_LIST_SCREEN);
	const keys = findBrowseKeys(page.html);
	const past = keys.find((k) => k.startsWith('StudentPastAssignments-'));
	if (!past) {
		throw new SkywardError('parse', 'Past assignments grid not found on the page.', {
			step: 'assignment-list'
		});
	}
	// no upcoming grid just means nothing is due, past still covers the gradebook
	const upcoming = keys.find((k) => k.startsWith('StudentUpcomingAssignments-'));

	const items: ListAssignment[] = [];
	const seen = new Set<string>();
	for (const key of upcoming ? [past, upcoming] : [past]) {
		for (const it of parseAssignmentRows(await fetchBrowse(http, district, page, key))) {
			if (seen.has(it.id)) continue;
			seen.add(it.id);
			items.push(it);
		}
	}
	return { filter: parseListFilter(page.html), items };
}
