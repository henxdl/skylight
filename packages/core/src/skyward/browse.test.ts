// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { PLANO_ISD } from './districts/plano.js';
import { HttpClient } from './http/client.js';
import { CookieJar } from './http/cookie-jar.js';
import {
	buildBrowseForm,
	extractBrowseConfig,
	fetchBrowse,
	fetchPanel,
	findBrowseKeys,
	loadScreen,
	readSessionGuidHash
} from './browse.js';

const HASH = 'sess-guid-hash_ABC-123';

const LANDING = `<html><script>
skyward.global = {virtualDir:"/PlanoISDTXSky/",sessionGuidHash:"${HASH}",windowGuid:"x"};
skyward.browse.browseList['StudentGrades-7'] = { browse:$('#StudentGrades-7'),id:'StudentGrades-7',browseId:4942,pageModule:"Grading",pageObject:"StudentSection",pageScreen:"StudentAccess",pageTab:'',browseName:"StudentGrades",routeModule:"Grading",routeObject:"StudentSection",dataModule:"Scheduling",dataObject:"StudentSection",data:{"StudentID":"1","filter":"{\\"@Type\\":\\"G\\"}"},rowDataDefinitions:undefined,queryParameterData:{"A":"1"},queryParameterDataHash:'QHASH',displayName:"Student Sections",headerNumber:3,requestDataHash:"RHASH",hideBrowseControl:true,rowsPerPageCap:null };skyward.browse.openBrowses.unshift('StudentGrades-7');
</script></html>`;

function fakeSkyward(): typeof fetch {
	return (async (input: string | URL, init: RequestInit = {}) => {
		const url = new URL(String(input));
		if (url.pathname.endsWith('/Grading/StudentSection/StudentAccess') && init.method === 'POST') {
			return new Response(null, {
				status: 302,
				headers: { location: `${url.origin}${url.pathname}?p=PP&w=WW` }
			});
		}
		if (url.pathname.endsWith('/Grading/StudentSection/StudentAccess')) {
			return new Response(LANDING, { headers: { 'content-type': 'text/html' } });
		}
		if (url.pathname.endsWith('/Grading/StudentSection/GetBrowse')) {
			const h = new Headers(init.headers);
			const form = new URLSearchParams(String(init.body));
			const ok =
				h.get('x-csrf-token') === HASH &&
				h.get('x-requested-with') === 'XMLHttpRequest' &&
				h.get('content-type') === 'application/x-www-form-urlencoded; charset=UTF-8' &&
				!h.has('upgrade-insecure-requests') &&
				url.searchParams.get('w') === 'WW' &&
				url.searchParams.get('p') === 'PP' &&
				form.get('requestDataHash') === 'RHASH';
			if (!ok) return new Response('Your current session has changed', { status: 403 });
			return new Response(JSON.stringify({ html: `<table data-echo="${form.get('browseId')}"></table>` }));
		}
		return new Response('nope', { status: 404 });
	}) as typeof fetch;
}

describe('browse config', () => {
	it('reads the session hash and finds grids', () => {
		expect(readSessionGuidHash(LANDING)).toBe(HASH);
		expect(findBrowseKeys(LANDING)).toEqual(['StudentGrades-7']);
	});

	it('extracts a config and serialises the form the way Skyward does', () => {
		const cfg = extractBrowseConfig(LANDING, 'StudentGrades-7');
		const form = buildBrowseForm(cfg, 'StudentGrades-7', 123);
		expect(form.routeModule).toBe('Grading');
		expect(form.browseId).toBe('StudentGrades-7');
		expect(form.timestamp).toBe('123');
		expect(form.queryParameterData).toBe('{"A":"1"}');
		expect(JSON.parse(form.postData!)).toEqual({ StudentID: '1', filter: '{"@Type":"G"}' });
		expect(form.hideBrowseControl).toBe('true');
		expect(form.rowsPerPageCap).toBe('');
		expect(form.performSearch).toBe('true');
		expect(Object.keys(form)).toHaveLength(55);
	});

	it('fails clearly when a grid is missing', () => {
		expect(() => extractBrowseConfig(LANDING, 'Nope-1')).toThrow(/not found/);
	});
});

describe('401 handling', () => {
	const gone = (async () => new Response('', { status: 401 })) as typeof fetch;
	const page = { w: 'W', p: 'P', sessionGuidHash: 'h', url: 'https://x.test/a' } as never;

	it('treats a 401 panel reply as an expired session', async () => {
		const http = new HttpClient({ fetch: gone, jar: new CookieJar() });
		await expect(fetchPanel(http, PLANO_ISD, page, '/Grading/Panel', {})).rejects.toMatchObject({ kind: 'expired', status: 401, detail: 'expired:panel:401' });
	});
});

describe('loadScreen + fetchBrowse', () => {
	it('gets grid HTML when the token, w/p and headers are right', async () => {
		const http = new HttpClient({ fetch: fakeSkyward(), jar: new CookieJar() });
		const page = await loadScreen(http, PLANO_ISD, '/Grading/StudentSection/StudentAccess');
		expect(page).toMatchObject({ w: 'WW', p: 'PP', sessionGuidHash: HASH });
		const html = await fetchBrowse(http, PLANO_ISD, page, 'StudentGrades-7');
		expect(html).toContain('data-echo="StudentGrades-7"');
	});

	it('reports a rejected request as an expired session, not a generic failure', async () => {
		const http = new HttpClient({ fetch: fakeSkyward(), jar: new CookieJar() });
		const page = await loadScreen(http, PLANO_ISD, '/Grading/StudentSection/StudentAccess');
		await expect(
			fetchBrowse(http, PLANO_ISD, { ...page, sessionGuidHash: 'wrong' }, 'StudentGrades-7')
		).rejects.toMatchObject({ kind: 'expired' });
	});
});
