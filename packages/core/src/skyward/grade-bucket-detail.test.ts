// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { PLANO_ISD } from './districts/plano.js';
import { HttpClient } from './http/client.js';
import { CookieJar } from './http/cookie-jar.js';
import type { ScreenPage } from './browse.js';
import { fetchGradeBucket } from './grade-bucket-detail.js';
import { ASSIGNMENTS_HTML, FLAGGED_ASSIGNMENTS_HTML, HEADER_HTML, WEIGHTS_HTML, detailsPopup } from './testing/bucket-fixtures.js';
import type { GradeCell } from './parse/student-grades.js';

const HASH = 'guid-hash';
const KEY = 'detailsPanel_SegmentedGradeBucketAssignments';
const PANEL_HTML =
	HEADER_HTML +
	`<script>skyward.browse.browseList['${KEY}'] = { id:'${KEY}',routeModule:"Gradebook",routeObject:"SegmentedBucket",` +
	`pageModule:"Gradebook",data:{"BucketID":"777"},requestDataHash:"RH" };</script>`;

function fakeSkyward(seen: string[], grid = ASSIGNMENTS_HTML, details: Record<string, string> = {}): typeof fetch {
	return (async (input: string | URL, init: RequestInit = {}) => {
		const url = new URL(String(input));
		const h = new Headers(init.headers);
		seen.push(`${init.method ?? 'GET'} ${url.pathname}`);
		const ok =
			h.get('x-csrf-token') === HASH &&
			h.get('x-requested-with') === 'XMLHttpRequest' &&
			url.searchParams.get('w') === 'WW' &&
			url.searchParams.get('p') === 'PP';
		if (!ok) return new Response('Your current session has changed', { status: 403 });

		if (url.pathname.endsWith('/GradeBucketBreakdownStudentAccess/777')) {
			if (init.method === 'POST') {
				return new Response(null, { status: 302, headers: { location: url.toString() } });
			}
			return new Response(PANEL_HTML);
		}
		if (url.pathname.endsWith('/Gradebook/SegmentedBucket/GetBrowse')) {
			return new Response(JSON.stringify({ html: grid }));
		}
		const popup = /\/Gradebook\/Assignment\/StudentAssignmentDetailsPopupStudentAccess\/(\d+)$/.exec(url.pathname);
		if (popup && details[popup[1]!]) return new Response(details[popup[1]!]);
		if (url.pathname.endsWith('/GradeBucketCalculationDetailsStudentAccess/777')) {
			return new Response(WEIGHTS_HTML);
		}
		return new Response('nope', { status: 404 });
	}) as typeof fetch;
}

const page: ScreenPage = {
	url: 'https://skyward.iscorp.com/PlanoISDTXSky/Grading/StudentSection/StudentAccess?p=PP&w=WW',
	html: '',
	w: 'WW',
	p: 'PP',
	sessionGuidHash: HASH
};

const cell: GradeCell = {
	raw: '91',
	percent: 91,
	bucketId: '777',
	bucketHash: 'H',
	postData: {
		module: 'Gradebook',
		object: 'ProgressReport',
		screen: 'GradeBucketBreakdownStudentAccess',
		primaryKey: '777'
	}
};

describe('fetchGradeBucket', () => {
	it("gets header, assignments and weights, keeping headers across Skyward's 302", async () => {
		const seen: string[] = [];
		const http = new HttpClient({ fetch: fakeSkyward(seen), jar: new CookieJar() });
		const detail = await fetchGradeBucket(http, PLANO_ISD, page, cell);

		expect(detail.header.course).toBe('BIOLOGY H');
		expect(detail.categories.map((c) => c.name)).toEqual(['Major Grades', 'Minor Grades']);
		expect(detail.weights?.map((w) => w.weightPercent)).toEqual([60, 40]);
		expect(seen.filter((s) => s.includes('GradeBucketBreakdownStudentAccess'))).toEqual([
			'POST /PlanoISDTXSky/Gradebook/ProgressReport/GradeBucketBreakdownStudentAccess/777',
			'GET /PlanoISDTXSky/Gradebook/ProgressReport/GradeBucketBreakdownStudentAccess/777'
		]);
	});

	it('refuses a cell without a drill-down form', async () => {
		const http = new HttpClient({ fetch: fakeSkyward([]), jar: new CookieJar() });
		await expect(fetchGradeBucket(http, PLANO_ISD, page, { ...cell, postData: null })).rejects.toMatchObject({
			kind: 'parse'
		});
	});

	describe('cached weights', () => {
		const calls = (seen: string[]) => seen.filter((s) => s.includes('GradeBucketCalculationDetailsStudentAccess'));

		it('skips the weights panel when every category is already known', async () => {
			const seen: string[] = [];
			const http = new HttpClient({ fetch: fakeSkyward(seen), jar: new CookieJar() });
			const d = await fetchGradeBucket(http, PLANO_ISD, page, cell, { skipWeights: true, knownCategories: ['major grades', 'Minor Grades'] });
			expect(calls(seen)).toEqual([]);
			expect(d.weights).toBeNull();
		});

		it('fetches them anyway when the bucket shows a category the cache lacks', async () => {
			const seen: string[] = [];
			const http = new HttpClient({ fetch: fakeSkyward(seen), jar: new CookieJar() });
			const d = await fetchGradeBucket(http, PLANO_ISD, page, cell, { skipWeights: true, knownCategories: ['Major Grades'] });
			expect(calls(seen)).not.toEqual([]);
			expect(d.weights?.map((w) => w.category)).toEqual(['Major Grades', 'Minor Grades']);
		});
	});

	describe('flagged assignments', () => {
		const details = { '22': detailsPopup({ noCount: true }), '23': detailsPopup({ missing: true }) };
		const popups = (seen: string[]) => seen.filter((s) => s.includes('StudentAssignmentDetailsPopupStudentAccess'));

		it('opens only the flagged ones, and trusts the box over the icon', async () => {
			const seen: string[] = [];
			const http = new HttpClient({ fetch: fakeSkyward(seen, FLAGGED_ASSIGNMENTS_HTML, details), jar: new CookieJar() });
			const d = await fetchGradeBucket(http, PLANO_ISD, page, cell, { skipWeights: true });
			const flags = d.categories[0]!.assignments.map((a) => [a.name, a.noCount]);

			expect(flags).toEqual([
				['Biome Presentations', false],
				['Test cover EC', true],
				['Unit 1 Test', false],
				['Unit 2 Test FRQ', false]
			]);
			expect(popups(seen)).toEqual([
				'POST /PlanoISDTXSky/Gradebook/Assignment/StudentAssignmentDetailsPopupStudentAccess/22',
				'POST /PlanoISDTXSky/Gradebook/Assignment/StudentAssignmentDetailsPopupStudentAccess/23'
			]);
			expect(d.detailsComplete).toBe(true);
		});

		it('says so when the budget stops it short, so the period is read again', async () => {
			const seen: string[] = [];
			const http = new HttpClient({ fetch: fakeSkyward(seen, FLAGGED_ASSIGNMENTS_HTML, details), jar: new CookieJar() });
			const d = await fetchGradeBucket(http, PLANO_ISD, page, cell, { skipWeights: true, detailLookups: 1 });
			expect(popups(seen)).toHaveLength(1);
			expect(d.detailsComplete).toBe(false);
		});

		it('treats a row it ran out of budget for as No Count rather than risk counting it wrongly', async () => {
			const seen: string[] = [];
			const http = new HttpClient({ fetch: fakeSkyward(seen, FLAGGED_ASSIGNMENTS_HTML, details), jar: new CookieJar() });
			const d = await fetchGradeBucket(http, PLANO_ISD, page, cell, { skipWeights: true, detailLookups: 1 });
			const flags = d.categories[0]!.assignments.map((a) => [a.name, a.noCount]);
			expect(flags).toEqual([
				['Biome Presentations', false],
				['Test cover EC', true],
				['Unit 1 Test', true],
				['Unit 2 Test FRQ', false]
			]);
		});

		it('leaves a dropped score out of the grade', async () => {
			const boxes = { '22': detailsPopup({ noCount: true }), '23': detailsPopup({ dropped: true }) };
			const http = new HttpClient({ fetch: fakeSkyward([], FLAGGED_ASSIGNMENTS_HTML, boxes), jar: new CookieJar() });
			const d = await fetchGradeBucket(http, PLANO_ISD, page, cell, { skipWeights: true });
			expect(d.categories[0]!.assignments.find((a) => a.name === 'Unit 1 Test')).toMatchObject({ noCount: true, dropped: true, earned: 90 });
			expect(d.categories[0]!.assignments.find((a) => a.name === 'Test cover EC')).toMatchObject({ noCount: true, dropped: false });
		});

		it('opens nothing when no row is flagged', async () => {
			const seen: string[] = [];
			const http = new HttpClient({ fetch: fakeSkyward(seen), jar: new CookieJar() });
			const d = await fetchGradeBucket(http, PLANO_ISD, page, cell);
			expect(popups(seen)).toEqual([]);
			expect(d.detailsComplete).toBe(true);
		});
	});
});
