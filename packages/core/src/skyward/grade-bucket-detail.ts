// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import type { DistrictConfig } from './districts/types.js';
import { SkywardError } from './errors.js';
import type { HttpClient } from './http/client.js';
import { fetchBrowse, fetchPanel, findBrowseKeys, type ScreenPage } from './browse.js';
import {
	inferDropped,
	parseAssignmentDetails,
	parseBucketAssignments,
	parseBucketHeader,
	parseCategoryWeights,
	type BucketCategory,
	type BucketHeader,
	type CategoryWeight
} from './parse/grade-bucket.js';
import type { GradeCell } from './parse/student-grades.js';

const norm = (s: string): string => s.trim().toLowerCase();

export interface GradeBucketDetail {
	header: BucketHeader;
	categories: BucketCategory[];
	weights: CategoryWeight[] | null;
	detailsComplete: boolean;
}

function bucketForm(cell: GradeCell): Record<string, string> {
	const form = cell.postData;
	if (!form?.module || !form.object || !form.screen || !form.primaryKey) {
		throw new SkywardError('parse', 'Grade cell has no drill-down form.', { step: 'bucket:form' });
	}
	return form;
}

const openPanel = (http: HttpClient, district: DistrictConfig, page: ScreenPage, form: Record<string, string>): Promise<string> =>
	fetchPanel(http, district, page, `/${form.module}/${form.object}/${form.screen}/${form.primaryKey}`, form, {
		renderType: 'contentOnly',
		renderInDetailsPanel: 'true',
		blah: String(Date.now())
	});

export const BUCKET_HEADER_COST = 2;

export async function fetchBucketHeader(http: HttpClient, district: DistrictConfig, page: ScreenPage, cell: GradeCell): Promise<BucketHeader> {
	return parseBucketHeader(await openPanel(http, district, page, bucketForm(cell)));
}

export async function fetchGradeBucket(
	http: HttpClient,
	district: DistrictConfig,
	page: ScreenPage,
	cell: GradeCell,
	options: { skipWeights?: boolean; detailLookups?: number; knownCategories?: readonly string[] } = {}
): Promise<GradeBucketDetail> {
	const panelHtml = await openPanel(http, district, page, bucketForm(cell));
	const header = parseBucketHeader(panelHtml);

	const key = findBrowseKeys(panelHtml).find((k) => k.includes('SegmentedGradeBucketAssignments'));
	if (!key) throw new SkywardError('parse', 'Assignments grid not found in the grade panel.', { step: 'bucket:grid' });
	const categories = parseBucketAssignments(await fetchBrowse(http, district, { ...page, html: panelHtml }, key));

	// No Count, missing and dropped assignments share the same icon, so the popup has to be opened to tell them apart
	let lookups = options.detailLookups ?? Infinity;
	let detailsComplete = true;
	for (const a of categories.flatMap((c) => c.assignments)) {
		const f = a.detailsForm;
		if (!a.flagged || !f?.module || !f.object || !f.screen || !f.assignmentId) continue;
		if (lookups <= 0) {
			// treated as No Count when the budget runs out; parseRev stays unstamped so it's re-read later
			detailsComplete = false;
			a.noCount = true;
			continue;
		}
		lookups--;
		const html = await fetchPanel(http, district, { ...page, html: panelHtml }, `/${f.module}/${f.object}/${f.screen}/${f.assignmentId}`, f, {
			renderType: 'contentOnly'
		});
		const flags = parseAssignmentDetails(html);
		a.noCount = flags.noCount || flags.dropped;
		a.dropped = flags.dropped;
		a.missing ||= flags.missing;
	}
	if (detailsComplete) inferDropped(categories);

	// a teacher can add a category mid-term, cached weights would leave it out of the grade
	const known = new Set((options.knownCategories ?? []).map(norm));
	const newCategory = !!options.knownCategories && categories.some((c) => c.assignments.length > 0 && !known.has(norm(c.name)));
	let weights: CategoryWeight[] | null = null;
	const calc = header.calculationForm;
	if ((!options.skipWeights || newCategory) && calc?.screen && calc.studentGradeBucketId) {
		const html = await fetchPanel(
			http,
			district,
			page,
			`/Gradebook/ProgressReport/${calc.screen}/${calc.studentGradeBucketId}`,
			calc
		);
		weights = parseCategoryWeights(html);
	}
	return { header, categories, weights, detailsComplete };
}
