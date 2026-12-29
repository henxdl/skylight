// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
// drives the real buildSnapshot against a fake skyward (sign-in chain, grid, buckets, assignment list) through
// the injected fetch; the world is mutated between syncs to play the teacher
import { describe, expect, it } from 'vitest';
import { PLANO_ISD } from '../skyward/districts/plano.js';
import { HttpClient } from '../skyward/http/client.js';
import { CookieJar } from '../skyward/http/cookie-jar.js';
import { HEADER_HTML } from '../skyward/testing/bucket-fixtures.js';
import {
	LIST_KEYS,
	listBrowse,
	listScreen,
	type FakeRow
} from '../skyward/testing/assignment-list-fixtures.js';
import { computeTermGrade } from '../grades/calc.js';
import { ATTENDANCE_MAX_AGE_MS, MAX_DETAIL_LOOKUPS, MESSAGES_MAX_AGE_MS, buildSnapshot } from './build.js';
import type { AuthStart, SkywardSession } from '../skyward/session.js';
import { CONTINUE_COST, outlook, requestTap } from './progress.js';
import type { Snapshot, SnapshotPeriod, SyncProgress } from './types.js';

interface Row {
	id: string | null;
	name: string;
	due: string; // mm/dd/yyyy like the bucket shows it
	earned: number | null;
	possible: number;
	flag?: boolean;
}

interface Bucket {
	// '' renders a blank cell with no bucket link, what skyward shows for a nine-weeks with nothing graded
	raw: string;
	cats: Record<string, Row[]>;
	panel?: string;
}

type World = Record<string, { name: string; periods: Record<string, Bucket> }>;

interface Opts {
	list?: 'AllYear' | 'Current' | 'fail';
	badge?: number;
	inbox?: 'fail';
}

const BASE = 'https://skyward.iscorp.com/PlanoISDTXSky';
const G = 'detailsPanel_SegmentedGradeBucketAssignments';
const P = 'StudentGrades-1';
const PERIODS = ['NW1', 'NW2'];
const DATES: Record<string, string> = {
	NW1: '08/11/2026-10/09/2026',
	NW2: '10/13/2026-12/18/2026'
};
const H = 3_600_000;
const T0 = Date.parse('2026-10-12T12:00:00.000Z');
const LIST_SCREEN = '/Gradebook/StudentAssignment/StudentAccessAssignmentList';
const ATT_SCREEN = '/Attendance/StudentAttendance/StudentAccess';
const ATT_PAGE = `<script>var x = { sessionGuidHash: 'guid-hash' };
skyward.browse.browseList['Attendance-9'] = { routeModule:"Attendance",routeObject:"StudentAttendance" };</script>`;
const ATT_GRID =
	'<div class="unlockedHeader"><table><tr><td class="browseHeaderColumn"><div class="headerTextDiv">Date</div></td>' +
	'<td class="browseHeaderColumn"><div class="headerTextDiv">1</div></td></tr></table></div><table><tbody></tbody></table>';
const ATT_LEGEND =
	'<div id="attendanceLegendContent"><div class="EntityDiv"><div><div class="sectionHeader"><h3 class="sectionHeader__text">Attendance Types</h3></div>' +
	'<span class="legendOptions"><span class="legendLeft">O</span><span class="legendRight">Other</span></span></div></div></div>';

const html = (body: string, cookies: string[] = []) => {
	const headers = new Headers({ 'content-type': 'text/html' });
	for (const c of cookies) headers.append('set-cookie', c);
	return new Response(body, { headers });
};
const redirect = (location: string, cookies: string[] = []) => {
	const headers = new Headers({ location });
	for (const c of cookies) headers.append('set-cookie', c);
	return new Response(null, { status: 302, headers });
};
const form = (action: string, saml?: string) =>
	html(
		`<form action="${action}" method="post">${saml ? `<input type="hidden" name="SAMLResponse" value="${saml}">` : ''}</form>`
	);

// the classlink -> adfs -> classlink idp -> skyward sts chain, only as strict as the provider needs
function signIn(url: URL, method: string, cookie: string): Response | null {
	const key = `${method} ${url.host}${url.pathname}`;
	switch (key) {
		case 'GET launchpad.classlink.com/pisd':
			return html('launchpad', ['clsession=live; Domain=classlink.com; path=/']);
		case 'GET tenant-management-service.classlink.io/login/v3.0/authenticate':
			return redirect('https://dirsync.pisd.edu/adfs/ls/idpinitiatedsignon.aspx?SAMLRequest=r');
		case 'GET dirsync.pisd.edu/adfs/ls/idpinitiatedsignon.aspx':
			return cookie.includes('MSISAuth')
				? form('/x', 'adfs')
				: form('/adfs/ls/idpinitiatedsignon.aspx?SAMLRequest=r');
		case 'POST dirsync.pisd.edu/adfs/ls/idpinitiatedsignon.aspx':
			return html('ok', ['MSISAuth=1; path=/']);
		case 'POST tenant-management-service.classlink.io/login/v3.0/authenticate':
			return html('ok');
		case 'GET idp.classlink.com/sso/select/YW9adUh6V2NONEk9':
			return form('/x', 'clsky');
		case 'POST skyward.iscorp.com/PlanoISDTXSkySTS/SSOAuthentication/AuthenticateSAMLResponse':
			return form('/PlanoISDTXSkySTS/SSOAuthentication/Finish', 'relay');
		case 'POST skyward.iscorp.com/PlanoISDTXSkySTS/SSOAuthentication/Finish':
			return redirect(`${BASE}/Home/StudentAccess/Home`, ['SessionIDPlanoISDTXSky=1; path=/']);
		case 'GET skyward.iscorp.com/PlanoISDTXSky/Home/StudentAccess/Home':
			return redirect(`${BASE}/Grading/StudentSection/StudentAccess`);
	}
	return null;
}

const bucketId = (course: string, period: string) => `${course}${period.startsWith('SE') ? 'E' : ''}${period.slice(2)}`;
const columns = (w: World) => [...PERIODS, ...(Object.values(w).some((c) => c.periods.SE1) ? ['SE1'] : [])];

const tr = (n: number, cls: string, cells: string[], first = '', link = '') =>
	`<tr id="${G}_unlockedRow${n}" class="${cls}"><td><div>${first}</div></td><td>${link}${cells[0]}</td>` +
	cells
		.slice(1)
		.map((c) => `<td>${c}</td>`)
		.join('') +
	'</tr>';

function bucketHtml(b: Bucket): string {
	let n = 0;
	const out: string[] = [];
	for (const [cat, rows] of Object.entries(b.cats)) {
		out.push(tr(n++, 'segmentedBrowseParentRow0', [cat, '', '', '', '']));
		for (const r of rows) {
			const link = r.id
				? `<a data-assignment-id="${r.id}" data-assignment-id-hash="AH${r.id}" data-module="Gradebook" data-object="Assignment" data-screen="StudentAssignmentDetailsPopupStudentAccess"></a>`
				: '';
			const icon = r.flag ? '<div class="assignmentRowRendererExclamationIcon"></div>' : '';
			const score =
				r.earned == null ? ['', ''] : [`${r.earned}.00%`, `${r.earned}.00 / ${r.possible}.00`];
			out.push(tr(n++, 'browseRow', [r.name, r.due, score[0]!, score[1]!, '1'], icon, link));
		}
	}
	return `<table>${out.join('')}</table>`;
}

function gridHtml(w: World): string {
	const head = ['Class', 'Missing Assignments', ...columns(w)]
		.map((l, i) => `<td><div id="${P}_unlockedHeaderColumnText_${i}"><div>${l}</div></div></td>`)
		.join('');
	const rows = Object.entries(w).map(([id, c], r) => {
		const cells = columns(w).map((p, i) => {
			const b = c.periods[p];
			if (!b?.raw) return `<td id="${P}_row${r}_col${i + 2}"><div></div></td>`;
			const bid = bucketId(id, p);
			const pd = JSON.stringify({
				module: 'Gradebook',
				object: 'ProgressReport',
				screen: 'GradeBucketBreakdownStudentAccess',
				primaryKey: bid
			});
			return `<td id="${P}_row${r}_col${i + 2}"><div><a data-student-grade-bucket-id="${bid}" data-postdata='${pd}'><span class="anchorText">${b.raw}</span></a></div></td>`;
		});
		return (
			`<tr id="${P}_unlockedRow${r}"><td id="${P}_row${r}_col0"><a data-studentsectionid="${id}" data-coursedescription="${c.name}" data-coursecode="C${id}"></a></td>` +
			`<td id="${P}_row${r}_col1">0</td>${cells.join('')}</tr>`
		);
	});
	return `<table><tr>${head}</tr></table><table>${rows.join('')}</table>`;
}

const GRID_PAGE = `<script>var x = { sessionGuidHash: 'guid-hash' };
skyward.browse.browseList['${P}'] = { routeModule:"Grading",routeObject:"StudentGrades" };</script>`;

const badgeHtml = (n: number) =>
	`<div id="MessageNotificationContainer"><div class="notificationBubble" data-count="${n}"></div></div>`;
const INBOX_CFG = {
	hashes: { dataSource: 'A', fields: 'B', filterType: 'C' },
	features: {
		dataSource: { typeIdentifier: 'mymessages', identifierField: 'MessageID' },
		fields: [],
		filterType: { typeIdentifier: 'SearchConditionFilter' },
		pagingType: { typeIdentifier: 'InfiniteScroll' }
	}
};
const INBOX_PAGE = `<script>var x = { sessionGuidHash: 'guid-hash' };</script>
<div id="MyMessagesInboxList" data-skyvue="${JSON.stringify(INBOX_CFG).replaceAll('"', '&quot;')}"></div>`;
const INBOX_REPLY = JSON.stringify({
	values: { $repeat: [1], MessageID: [5], From: ['Ms. Example'], Subject: ['Hi'], TruncatedContent: ['Hello'], CreatedTime: ['2026-10-01T08:00:00.0000000'], IsRead: [false] }
});

const WEIGHTS = (cats: string[]) =>
	`<table><tr><td id="CG_unlockedHeaderColumnText_0"><div>Category Description</div></td><td id="CG_unlockedHeaderColumnText_1"><div>Weight Percent</div></td></tr>` +
	cats
		.map((c, i) => `<tr id="CG_unlockedRow${i}"><td>${c}</td><td>${i === 0 ? 60 : 40}</td></tr>`)
		.join('') +
	'</table>';

const iso = (d: string) => `${d.slice(6)}-${d.slice(0, 2)}-${d.slice(3, 5)}`;

// every linked bucket row also shows up in the list, scored or not
function listRows(w: World): FakeRow[] {
	const out: FakeRow[] = [];
	for (const [sid, c] of Object.entries(w))
		for (const b of Object.values(c.periods))
			for (const [category, rows] of Object.entries(b.cats))
				for (const r of rows) {
					if (!r.id) continue;
					out.push({
						id: r.id,
						due: iso(r.due),
						name: r.name,
						course: c.name,
						category,
						earned: r.earned == null ? '' : `${r.earned}.00`,
						max: `${r.possible}.00`,
						sid
					});
				}
	return out;
}

function fakeSkyward(w: World, log: string[], opts: Opts): typeof fetch {
	const bucket = (bid: string): Bucket | undefined => {
		for (const [id, c] of Object.entries(w))
			for (const [p, b] of Object.entries(c.periods)) if (bucketId(id, p) === bid) return b;
		return undefined;
	};
	return (async (input: string | URL, init: RequestInit = {}) => {
		const url = new URL(String(input));
		const method = init.method ?? 'GET';
		const auth = signIn(url, method, new Headers(init.headers).get('cookie') ?? '');
		if (auth) return auth;
		const path = url.pathname.replace('/PlanoISDTXSky', '');
		const post = method === 'POST';
		const body = new URLSearchParams(String(init.body ?? ''));
		log.push(`${method} ${path}`);
		if (path === '/Grading/StudentSection/StudentAccess') {
			if (post) return redirect(`${BASE}${path}?w=WW&p=PP`);
			return new Response(GRID_PAGE + (opts.badge != null ? badgeHtml(opts.badge) : ''));
		}
		if (path === '/Grading/StudentGrades/GetBrowse')
			return new Response(JSON.stringify({ html: gridHtml(w) }));
		if (path === LIST_SCREEN) {
			if (opts.list === 'fail') return new Response('nope', { status: 500 });
			if (post) return redirect(`${BASE}${path}?w=WW&p=PP`);
			return new Response(listScreen(opts.list ?? 'AllYear'));
		}
		if (path === '/Gradebook/Assignment/GetBrowse') {
			const key = body.get('browseId');
			return new Response(
				JSON.stringify({ html: listBrowse(key ?? '', key === LIST_KEYS.past ? listRows(w) : []) })
			);
		}
		if (path === '/Gradebook/SegmentedBucket/GetBrowse') {
			const bid =
				(JSON.parse(body.get('postData') ?? '{}') as { BucketID?: string }).BucketID ?? '';
			return new Response(JSON.stringify({ html: bucketHtml(bucket(bid)!) }));
		}
		// every panel post 302s back to itself like skyward does
		if (post && path.startsWith('/Gradebook/')) return redirect(url.toString());
		const panel = /^\/Gradebook\/ProgressReport\/GradeBucketBreakdownStudentAccess\/(\w+)$/.exec(
			path
		);
		if (panel && /E\d$/.test(panel[1]!)) {
			const b = bucket(panel[1]!)!;
			if (b.panel === 'broken') return new Response('<div></div>');
			return new Response(HEADER_HTML.replace('<div>NW1</div>', '<div>SE1</div>').replace('91.25 %', b.panel ?? `${b.raw} %`));
		}
		if (panel) {
			const bid = panel[1]!;
			const p = `NW${bid.slice(-1)}`;
			return new Response(
				HEADER_HTML.replaceAll('777', bid)
					.replace('<div>NW1</div>', `<div>${p}</div>`)
					.replace('08/11/2026-10/09/2026', DATES[p]!) +
					`<script>skyward.browse.browseList['${G}'] = { routeModule:"Gradebook",routeObject:"SegmentedBucket",data:{"BucketID":"${bid}"} };</script>`
			);
		}
		if (path.startsWith('/Gradebook/Assignment/StudentAssignmentDetailsPopupStudentAccess/'))
			return new Response('<div></div>');
		if (path === ATT_SCREEN) return post ? redirect(`${BASE}${path}?w=WW&p=PP`) : new Response(ATT_PAGE);
		if (path === '/Attendance/StudentAttendance/GetBrowse') return new Response(JSON.stringify({ html: ATT_GRID }));
		if (path.startsWith('/Attendance/StudentAttendance/GetStudentAttendanceLegendStudentAccess')) return new Response(ATT_LEGEND);
		const calc =
			/^\/Gradebook\/ProgressReport\/GradeBucketCalculationDetailsStudentAccess\/(\w+)$/.exec(path);
		if (calc) return new Response(WEIGHTS(Object.keys(bucket(calc[1]!)!.cats)));
		if (path === '/MessageCenter/Message/MyMessages') {
			if (opts.inbox === 'fail') return new Response('nope', { status: 500 });
			return post ? redirect(`${BASE}${path}?w=WW&p=PP`) : new Response(INBOX_PAGE);
		}
		if (path === '/SkySys/VueData/GetData/') return new Response(INBOX_REPLY);
		// history and grade level: not under test, they fail and fall back
		return new Response('nope', { status: 404 });
	}) as typeof fetch;
}

async function sync(w: World, at: number, previous: Snapshot | null, budget = 46, opts: Opts = {}) {
	const log: string[] = [];
	const http = new HttpClient({ fetch: fakeSkyward(w, log, opts), jar: new CookieJar() });
	const snap = await buildSnapshot(http, PLANO_ISD, { username: 'u', password: 'p' }, () => {}, {
		previous,
		budget,
		now: () => at
	});
	const buckets = log
		.filter((l) => l.startsWith('GET /Gradebook/ProgressReport/GradeBucketBreakdownStudentAccess/'))
		.map((l) => l.split('/').at(-1)!);
	return { snap, log, used: http.totalRequests, buckets };
}

const r = (
	id: string | null,
	name: string,
	due: string,
	earned: number | null,
	possible = 100
): Row => ({ id, name, due, earned, possible });
const course = (s: Snapshot, id: string) => s.courses.find((c) => c.id === id)!;
const ids = (s: Snapshot, id: string, period: string) =>
	course(s, id).periods[period]?.assignments.map((a) => a.id) ?? [];

function nw1World(): World {
	return {
		A: {
			name: 'ALGEBRA',
			periods: {
				NW1: {
					raw: '90',
					cats: {
						'Major Grades': [r('11', 'Test 1', '09/10/2026', 90)],
						'Minor Grades': [r('12', 'Quiz 1', '09/12/2026', 90)]
					}
				}
			}
		},
		B: {
			name: 'BIOLOGY',
			periods: {
				NW1: {
					raw: '85',
					cats: {
						'Major Grades': [r('21', 'Lab 1', '09/10/2026', 85)],
						'Minor Grades': [r('22', 'Quiz 1', '09/12/2026', 85)]
					}
				}
			}
		}
	};
}

describe('buildSnapshot with the assignment list', () => {
	it('fills a blank new nine-weeks from the list, then opens its bucket once the cell gets a link (real AP environmental science case)', async () => {
		const w = nw1World();
		w.A!.periods.NW1!.raw = '96';
		w.A!.periods.NW1!.cats['Major Grades']![0]!.earned = 100;
		const six = [
			'10/19/2026',
			'10/21/2026',
			'10/23/2026',
			'10/26/2026',
			'10/28/2026',
			'10/30/2026'
		];
		w.A!.periods.NW2 = {
			raw: '',
			cats: { 'Major Grades': six.map((d, i) => r(`3${i}`, `Item ${i}`, d, null)) }
		};

		const { snap, buckets } = await sync(w, T0, null);
		expect(buckets).toEqual(['A1', 'B1']);
		const p = course(snap, 'A').periods.NW2!;
		expect(p).toMatchObject({ skywardPercent: null, termStart: null, readRaw: '', listOnly: true });
		expect(p.assignments).toHaveLength(6);
		// borrowed from NW1 until the bucket can be read
		expect(p.weights).toEqual(course(snap, 'A').periods.NW1!.weights);
		expect(computeTermGrade(p.assignments, p.weights).percent).toBeNull();
		expect(course(snap, 'A').grid.NW2).toBeUndefined();

		w.A!.periods.NW2!.raw = '95';
		w.A!.periods.NW2!.cats['Major Grades']![0]!.earned = 95;
		const next = await sync(w, T0 + H, snap);
		expect(next.buckets).toEqual(['A2']);
		const read = course(next.snap, 'A').periods.NW2!;
		expect(read.listOnly).toBeUndefined();
		expect(read.termStart).toBe('2026-10-13');
		expect(read.assignments).toHaveLength(6);
	});

	it('picks up an ungraded item and an on-average score without a single bucket request', async () => {
		const w = nw1World();
		const { snap: s0 } = await sync(w, T0, null);
		w.A!.periods.NW1!.cats['Minor Grades']!.push(
			r('13', 'Homework 3', '10/06/2026', null),
			r('14', 'Quiz 2', '10/07/2026', 90)
		);

		// the grid didn't move, the list still shows both a few minutes later
		const { snap, buckets, log } = await sync(w, T0 + 5 * 60_000, s0);
		expect(buckets).toEqual([]);
		expect(log.some((l) => l.includes(LIST_SCREEN))).toBe(true);
		expect(ids(snap, 'A', 'NW1')).toEqual(['11', '12', '13', '14']);
	});

	it('accepts a score change the list explains, with no bucket request', async () => {
		const w = nw1World();
		const { snap: s0 } = await sync(w, T0, null);
		// minor goes from 85 to (85 + 95) / 2 = 90, so 0.6 * 85 + 0.4 * 90 = 87
		w.B!.periods.NW1!.cats['Minor Grades']!.push(r('23', 'Late quiz', '10/08/2026', 95));
		w.B!.periods.NW1!.raw = '87';
		const { snap, buckets, log } = await sync(w, T0 + 5 * 60_000, s0);
		expect(buckets).toEqual([]);
		expect(log.filter((l) => l.includes(LIST_SCREEN))).toHaveLength(2);
		expect(ids(snap, 'B', 'NW1')).toEqual(['21', '22', '23']);
		expect(course(snap, 'B').periods.NW1!.readRaw).toBe('87');
	});

	it("opens the bucket when the list doesn't explain the grid", async () => {
		const w = nw1World();
		const { snap: s0 } = await sync(w, T0, null);
		// the grid disagrees with the list's numbers, e.g. a No Count only the bucket's popup shows
		w.B!.periods.NW1!.cats['Minor Grades']!.push(r('23', 'Late quiz', '10/08/2026', 95));
		w.B!.periods.NW1!.raw = '85';
		w.A!.periods.NW1!.raw = '91';
		const { buckets } = await sync(w, T0 + 2 * H, s0);
		expect(buckets).toEqual(['A1', 'B1']);
	});

	it('fetches the weights again when a new category shows up', async () => {
		const w = nw1World();
		const { snap: s0 } = await sync(w, T0, null);
		w.B!.periods.NW1!.cats.Projects = [r('29', 'Poster', '10/01/2026', 50)];
		w.B!.periods.NW1!.raw = '80';
		const { snap, log } = await sync(w, T0 + H, s0);
		expect(log.some((l) => l.includes('GradeBucketCalculationDetailsStudentAccess/B1'))).toBe(true);
		expect(log.some((l) => l.includes('GradeBucketCalculationDetailsStudentAccess/A1'))).toBe(
			false
		);
		const p = course(snap, 'B').periods.NW1!;
		expect(p.weights?.map((x) => x.category)).toEqual(['Major Grades', 'Minor Grades', 'Projects']);
		expect(computeTermGrade(p.assignments, p.weights).unweightedCategories).toEqual([]);
	});

	it('gives repeated unlinked rows their own ids and keeps each name', async () => {
		const w = nw1World();
		w.A!.periods.NW1!.cats['Minor Grades']!.push(
			r(null, 'Warmup', '10/05/2026', 100),
			r(null, 'Warmup', '10/05/2026', 80)
		);
		w.A!.periods.NW1!.raw = '91';
		const { snap } = await sync(w, T0, null);
		const items = course(snap, 'A').periods.NW1!.assignments.filter((a) => a.name === 'Warmup');
		expect(items.map((a) => a.id)).toEqual([
			'Minor Grades:Warmup:2026-10-05',
			'Minor Grades:Warmup:2026-10-05:2'
		]);
	});

	it(`opens at most ${MAX_DETAIL_LOOKUPS} detail popups per period`, async () => {
		const w = nw1World();
		w.A!.periods.NW1!.cats['Minor Grades'] = Array.from({ length: 10 }, (_, i) => ({
			...r(`5${i}`, `Flagged ${i}`, '09/20/2026', null),
			flag: true
		}));
		const { snap, log } = await sync(w, T0, null);
		expect(
			log.filter((l) =>
				l.startsWith('GET /Gradebook/Assignment/StudentAssignmentDetailsPopupStudentAccess/')
			)
		).toHaveLength(MAX_DETAIL_LOOKUPS);
		// the rest are guessed No Count, so the period is read again next time
		expect(course(snap, 'A').periods.NW1!.parseRev).toBeUndefined();
	});
});

describe('buildSnapshot when the list is missing', () => {
	for (const list of ['fail', 'Current'] as const) {
		it(`goes grid-only when the list ${list === 'fail' ? 'fails' : 'is on the current term'}`, async () => {
			const w = nw1World();
			const { snap: s0 } = await sync(w, T0, null, 46, { list });
			expect(s0.listAt).toBeUndefined();
			w.A!.periods.NW1!.cats['Minor Grades']!.push(r('13', 'Homework 3', '10/06/2026', null));
			const quiet = await sync(w, T0 + 2 * H, s0, 46, { list });
			expect(quiet.buckets).toEqual([]);
			expect(ids(quiet.snap, 'A', 'NW1')).toEqual(['11', '12']);

			w.A!.periods.NW1!.cats['Minor Grades']!.push(r('14', 'Quiz 2', '10/07/2026', 100));
			w.A!.periods.NW1!.raw = '92';
			const moved = await sync(w, T0 + 3 * H, quiet.snap, 46, { list });
			expect(moved.buckets).toEqual(['A1']);
			expect(ids(moved.snap, 'A', 'NW1')).toEqual(['11', '12', '13', '14']);
		});
	}

	it('re-reads a period a day after its own read even when the user syncs every hour', async () => {
		const w = nw1World();
		let prev = (await sync(w, T0, null, 46, { list: 'fail' })).snap;
		const reads: string[] = [];
		for (let h = 1; h <= 25; h++) {
			const s = await sync(w, T0 + h * H, prev, 46, { list: 'fail' });
			reads.push(...s.buckets);
			prev = s.snap;
		}
		expect(reads).toEqual(['A1', 'B1']);
	});
});

describe('buildSnapshot inbox', () => {
	const reads = (log: string[]) => log.filter((l) => l === 'POST /SkySys/VueData/GetData/').length;

	it('keeps the list in the snapshot and only rereads when the badge moves or the copy ages out', async () => {
		const w = nw1World();
		const s0 = await sync(w, T0, null, 46, { badge: 1 });
		expect(reads(s0.log)).toBe(1);
		expect(s0.snap.messages?.map((m) => [m.id, m.read])).toEqual([['5', false]]);
		expect(s0.snap.messagesUnread).toBe(1);

		const quiet = await sync(w, T0 + 30 * 60_000, s0.snap, 46, { badge: 1 });
		expect(reads(quiet.log)).toBe(0);
		expect(quiet.snap.messages).toEqual(s0.snap.messages);

		const moved = await sync(w, T0 + 40 * 60_000, quiet.snap, 46, { badge: 2 });
		expect(reads(moved.log)).toBe(1);
		expect(moved.snap.messagesUnread).toBe(2);

		const aged = await sync(w, T0 + 40 * 60_000 + MESSAGES_MAX_AGE_MS, moved.snap, 46, { badge: 2 });
		expect(reads(aged.log)).toBe(1);
	});

	it('keeps the stored inbox unstamped through a failed read', async () => {
		const w = nw1World();
		const s0 = await sync(w, T0, null);
		const failed = await sync(w, T0 + MESSAGES_MAX_AGE_MS, s0.snap, 46, { inbox: 'fail' });
		expect(failed.snap.messages).toEqual(s0.snap.messages);
		expect(failed.snap.messagesAt).toBe(s0.snap.messagesAt);
	});

	it('gives the budget to grades first and leaves the read for a later run', async () => {
		const w = nw1World();
		const { used, snap } = await sync(w, T0, null, 29);
		expect(used).toBeLessThanOrEqual(29);
		expect(snap.incomplete).toBe(true);
		expect(snap.messages).toBeUndefined();
		const next = await sync(w, T0 + 60_000, snap);
		expect(next.snap.incomplete).toBeUndefined();
		expect(next.snap.messages).toHaveLength(1);
	});
});

describe('buildSnapshot budget', () => {
	// the requests a run spends before any bucket: sign-in, grid, list, the extras
	async function overhead(w: World, previous: Snapshot, at: number, opts: Opts): Promise<number> {
		const { used, log } = await sync(structuredClone(w), at, previous, 200, opts);
		const first = log.findIndex((l) =>
			l.startsWith('POST /Gradebook/ProgressReport/GradeBucketBreakdownStudentAccess/')
		);
		return first === -1 ? used : used - (log.length - first);
	}

	it('keeps a copy that missed the budget stale, and the continuation run refetches it', async () => {
		const opts: Opts = { list: 'fail' };
		const w = nw1World();
		const { snap: s0 } = await sync(w, T0, null, 46, opts);
		w.B!.periods.NW1!.cats['Minor Grades']!.push(r('23', 'Late quiz', '10/08/2026', 95));
		w.B!.periods.NW1!.raw = '87';

		const tight = await overhead(w, s0, T0 + 5 * 60_000, opts);
		const { snap: s1, used, buckets } = await sync(w, T0 + 5 * 60_000, s0, tight + 2, opts);
		expect(buckets).toEqual([]);
		expect(used).toBeLessThanOrEqual(tight + 2);
		expect(s1.incomplete).toBe(true);
		expect(s1.resumeFrom).toBe('B');
		expect(course(s1, 'B').grid.NW1!.raw).toBe('87');
		expect(course(s1, 'B').periods.NW1!.readRaw).toBe('85');

		const s2 = await sync(w, T0 + 6 * 60_000, s1, 46, opts);
		expect(s2.buckets).toEqual(['B1']);
		expect(s2.snap.incomplete).toBeUndefined();
		expect(ids(s2.snap, 'B', 'NW1')).toEqual(['21', '22', '23']);
	});

	it('reads changed periods before brand-new ones, and starts after the course that missed last time', async () => {
		const opts: Opts = { list: 'fail' };
		const w: World = {
			...nw1World(),
			C: {
				name: 'CHEMISTRY',
				periods: {
					NW1: { raw: '80', cats: { 'Major Grades': [r('31', 'Lab', '09/10/2026', 80)] } }
				}
			}
		};
		const { snap: s0 } = await sync(w, T0, null, 60, opts);
		w.A!.periods.NW2 = {
			raw: '95',
			cats: { 'Major Grades': [r('15', 'Test 2', '10/14/2026', 95)] }
		};
		w.B!.periods.NW1!.raw = '86';
		w.C!.periods.NW1!.raw = '81';

		// room for one skip-weights bucket only: B (changed, first in grid order among changed) wins over A's new NW2
		const at = T0 + 5 * 60_000;
		const tight = await overhead(w, s0, at, opts);
		const s1 = await sync(w, at, s0, tight + 3, opts);
		expect(s1.buckets).toEqual(['B1']);
		expect(s1.snap.resumeFrom).toBe('C');

		// C missed last time, so it goes first now even though B changed again
		w.B!.periods.NW1!.raw = '87';
		// a continuation run skips the extras, so its overhead is smaller
		const tight2 = await overhead(w, s1.snap, at + 60_000, opts);
		const s2 = await sync(w, at + 60_000, s1.snap, tight2 + 3, opts);
		expect(s2.buckets).toEqual(['C1']);
		expect(s2.snap.resumeFrom).toBe('B');
	});
});

describe('buildSnapshot with a snapshot saved before readRaw', () => {
	const strip = (s: Snapshot): Snapshot => {
		const { listAt: _, ...rest } = s;
		return {
			...rest,
			courses: s.courses.map((c) => ({
				...c,
				periods: Object.fromEntries(
					Object.entries(c.periods).map(([k, p]): [string, SnapshotPeriod] => {
						const { readRaw: _r, readAt: _a, listHash: _h, listIds: _i, ...old } = p;
						return [k, old];
					})
				)
			}))
		};
	};

	it('verifies the old copies through the list instead of refetching every one', async () => {
		const w = nw1World();
		const old = strip((await sync(w, T0, null)).snap);
		const { snap, buckets } = await sync(w, T0 + 5 * 60_000, old);
		expect(buckets).toEqual([]);
		expect(course(snap, 'A').periods.NW1!.readRaw).toBe('90');
		expect(snap.listAt).toBeDefined();
	});

	it('falls back to the old grid comparison without the list', async () => {
		const w = nw1World();
		const old = strip((await sync(w, T0, null, 46, { list: 'fail' })).snap);
		const { snap, buckets } = await sync(w, T0 + 5 * 60_000, old, 46, { list: 'fail' });
		expect(buckets).toEqual([]);
		expect(course(snap, 'B').periods.NW1!.readRaw).toBe('85');
	});
});

describe('buildSnapshot request cost', () => {
	const attReads = (log: string[]) => log.filter((l) => l === `POST ${ATT_SCREEN}`).length;

	it('spends only sign-in and the grid on a quiet sync, and reads attendance a few times a day', async () => {
		const w = nw1World();
		const s0 = await sync(w, T0, null);
		expect(attReads(s0.log)).toBe(1);
		expect(s0.snap.attendance?.legend.types).toEqual({});
		expect(s0.snap.attendanceAt).toBe(new Date(T0).toISOString());

		const quiet = await sync(w, T0 + 30 * 60_000, s0.snap);
		expect(attReads(quiet.log)).toBe(0);
		expect(quiet.snap.attendance).toEqual(s0.snap.attendance);
		expect(quiet.snap.attendanceAt).toBe(s0.snap.attendanceAt);
		// history and grade level fail in this fake so they're retried, everything else is reused
		expect(quiet.log.slice(0, 3)).toEqual([
			'POST /Grading/StudentSection/StudentAccess',
			'GET /Grading/StudentSection/StudentAccess',
			'POST /Grading/StudentGrades/GetBrowse'
		]);

		const due = await sync(w, T0 + ATTENDANCE_MAX_AGE_MS, quiet.snap);
		expect(attReads(due.log)).toBe(1);
		expect(due.snap.attendanceAt).toBe(new Date(T0 + ATTENDANCE_MAX_AGE_MS).toISOString());
		// attendance with legend known (3), inbox (3); both runs read the list
		expect(due.used - quiet.used).toBe(6);
	});

	it('reads attendance once for a snapshot saved before attendanceAt existed', async () => {
		const w = nw1World();
		const { attendanceAt: _, ...old } = (await sync(w, T0, null)).snap;
		const s = await sync(w, T0 + 5 * 60_000, old);
		expect(attReads(s.log)).toBe(1);
		expect(attReads((await sync(w, T0 + 10 * 60_000, s.snap)).log)).toBe(0);
	});

	it('hands the caller the signed-in session once', async () => {
		const seen: string[] = [];
		const http = new HttpClient({ fetch: fakeSkyward(nw1World(), [], {}), jar: new CookieJar() });
		await buildSnapshot(http, PLANO_ISD, { username: 'u', password: 'p' }, () => {}, {
			now: () => T0,
			onSession: (s, h) => {
				expect(h).toBe(http);
				seen.push(s.districtId);
			}
		});
		expect(seen).toEqual([PLANO_ISD.id]);
	});
});

describe('buildSnapshot progress', () => {
	async function watch(w: World, at: number, previous: Snapshot | null, budget = 46, auth?: AuthStart) {
		const seen: SyncProgress[] = [];
		const tap = requestTap();
		const http = new HttpClient({ fetch: fakeSkyward(w, [], {}), jar: auth?.from === 'skyward' ? CookieJar.fromJSON(auth.session.cookies) : new CookieJar(), onTrace: tap.fire });
		let session: SkywardSession | null = null;
		const snap = await buildSnapshot(http, PLANO_ISD, { username: 'u', password: 'p' }, (p) => seen.push(p), {
			previous,
			budget,
			now: () => at,
			tap,
			...(auth ? { auth } : {}),
			onSession: (s) => (session = s)
		});
		return { snap, seen, used: http.totalRequests, session: session! };
	}

	it('counts every request as it lands and ends at exactly what was spent', async () => {
		const { seen, used } = await watch(nw1World(), T0, null, 200);
		const done = seen.map((p) => p.done);
		expect(done).toEqual([...done].sort((a, b) => a - b));
		for (let n = 1; n <= used; n++) expect(done).toContain(n);
		expect(seen.every((p) => p.total >= p.done)).toBe(true);
		expect(seen.at(-1)).toMatchObject({ stage: 'finish', done: used, total: used, planned: true });
	});

	it('guesses the total until the grid is read, then plans it', async () => {
		const { seen } = await watch(nw1World(), T0, null, 200);
		const first = seen.findIndex((p) => p.planned);
		expect(seen.slice(0, first).map((p) => p.stage)).toEqual(expect.arrayContaining(['auth', 'grid']));
		expect(seen.slice(first).every((p) => p.planned)).toBe(true);
		const courses = new Set(seen.filter((p) => p.stage === 'course').map((p) => `${p.label} ${p.n}/${p.of}`));
		expect([...courses]).toEqual(['ALGEBRA 1/2', 'BIOLOGY 2/2']);
	});

	it('leaves the continuation run in the total when the budget runs out, and that run finishes it', async () => {
		const w = nw1World();
		const one = await watch(w, T0, null, 30);
		expect(one.snap.incomplete).toBe(true);
		const end = one.seen.at(-1)!;
		expect(end.done).toBe(one.used);
		expect(end.total).toBeGreaterThan(end.done);

		const two = await watch(w, T0 + 60_000, one.snap, 46, { from: 'skyward', session: one.session });
		expect(two.snap.incomplete).toBeUndefined();
		expect(two.seen.at(-1)).toMatchObject({ done: two.used, total: two.used });
		expect(end.total).toBe(one.used + two.used);
	});

	it('spills what the budget cannot hold into continuation runs that each resume and reread the grid', () => {
		expect(outlook(10, 20, 46)).toBe(30);
		expect(outlook(40, 20, 46)).toBe(40 + 20 + CONTINUE_COST);
		expect(outlook(46, 90, 46)).toBe(46 + 90 + 3 * CONTINUE_COST);
	});
});

describe('buildSnapshot semester exams', () => {
	function examWorld(panel = '96.30 %'): World {
		const w = nw1World();
		w.A!.periods.SE1 = { raw: '96', cats: {}, panel };
		return w;
	}
	const examReads = (log: string[]) => log.filter((l) => l === 'GET /Gradebook/ProgressReport/GradeBucketBreakdownStudentAccess/AE1').length;

	it('reads the exact exam score from its panel instead of the rounded grid cell', async () => {
		const { snap, log } = await sync(examWorld(), T0, null);
		expect(course(snap, 'A').grid.SE1).toEqual({ raw: '96', percent: 96.3, readAt: new Date(T0).toISOString() });
		expect(examReads(log)).toBe(1);
	});

	it('keeps the exact score without reopening the panel while the cell is unchanged and the read is fresh', async () => {
		const first = await sync(examWorld(), T0, null);
		const again = await sync(examWorld(), T0 + H, first.snap);
		expect(course(again.snap, 'A').grid.SE1?.percent).toBe(96.3);
		expect(examReads(again.log)).toBe(0);
	});

	it('reopens the panel once the grid cell moves', async () => {
		const first = await sync(examWorld(), T0, null);
		const w = examWorld('97.40 %');
		w.A!.periods.SE1!.raw = '97';
		const again = await sync(w, T0 + H, first.snap);
		expect(course(again.snap, 'A').grid.SE1?.percent).toBe(97.4);
		expect(examReads(again.log)).toBe(1);
	});

	it('keeps the exact score past a day while the cell is unchanged', async () => {
		const first = await sync(examWorld(), T0, null);
		const again = await sync(examWorld(), T0 + 72 * H, first.snap);
		expect(course(again.snap, 'A').grid.SE1?.percent).toBe(96.3);
		expect(examReads(again.log)).toBe(0);
	});

	it('keeps the grid score and finishes the sync when exam panels are unreadable', async () => {
		const w = examWorld('broken');
		for (const id of ['B', 'C', 'D']) w[id] = { name: `COURSE ${id}`, periods: { SE1: { raw: '90', cats: {}, panel: 'broken' } } };
		const { snap, log } = await sync(w, T0, null);
		expect(course(snap, 'A').grid.SE1).toEqual({ raw: '96', percent: 96 });
		expect(course(snap, 'D').grid.SE1).toEqual({ raw: '90', percent: 90 });
		expect(log.filter((l) => /^GET .*GradeBucketBreakdownStudentAccess\/\wE1$/.test(l))).toHaveLength(1);
	});

	it('falls back to the grid when the panel figure does not round to it', async () => {
		const { snap } = await sync(examWorld('88.10 %'), T0, null);
		expect(course(snap, 'A').grid.SE1?.percent).toBe(96);
	});
});
