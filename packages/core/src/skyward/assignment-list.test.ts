// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { PLANO_ISD } from './districts/plano.js';
import { HttpClient } from './http/client.js';
import { CookieJar } from './http/cookie-jar.js';
import { ASSIGNMENT_LIST_COST, fetchAssignmentList } from './assignment-list.js';
import {
	LIST_KEYS,
	PAST_ROWS,
	UPCOMING_ROWS,
	listBrowse,
	listScreen
} from './testing/assignment-list-fixtures.js';

const SCREEN = '/Gradebook/StudentAssignment/StudentAccessAssignmentList';

function fakeSkyward(seen: string[], screen = listScreen()): typeof fetch {
	return (async (input: string | URL, init: RequestInit = {}) => {
		const url = new URL(String(input));
		const form = new URLSearchParams(String(init.body ?? ''));
		seen.push(
			`${init.method ?? 'GET'} ${url.pathname}${form.get('browseId') ? ` ${form.get('browseId')}` : ''}`
		);
		if (url.pathname.endsWith(SCREEN) && init.method === 'POST') {
			return new Response(null, {
				status: 302,
				headers: { location: `${url.origin}${url.pathname}?p=PP&w=WW` }
			});
		}
		if (url.pathname.endsWith(SCREEN)) return new Response(screen);
		if (url.pathname.endsWith('/Gradebook/Assignment/GetBrowse')) {
			const h = new Headers(init.headers);
			if (h.get('x-csrf-token') !== 'guid-hash' || url.searchParams.get('w') !== 'WW') {
				return new Response('Your current session has changed', { status: 403 });
			}
			const key = form.get('browseId');
			const rows =
				key === LIST_KEYS.past ? PAST_ROWS : key === LIST_KEYS.upcoming ? UPCOMING_ROWS : [];
			return new Response(JSON.stringify({ html: listBrowse(key ?? '', rows) }));
		}
		return new Response('nope', { status: 404 });
	}) as typeof fetch;
}

describe('fetchAssignmentList', () => {
	it('loads the screen and only the past and upcoming grids', async () => {
		const seen: string[] = [];
		const http = new HttpClient({ fetch: fakeSkyward(seen), jar: new CookieJar() });
		const list = await fetchAssignmentList(http, PLANO_ISD);
		// strip the district's virtual dir
		expect(seen.map((s) => s.replace(/^(\w+) \/[^/]+/, '$1 '))).toEqual([
			`POST ${SCREEN}`,
			`GET ${SCREEN}`,
			`POST /Gradebook/Assignment/GetBrowse ${LIST_KEYS.past}`,
			`POST /Gradebook/Assignment/GetBrowse ${LIST_KEYS.upcoming}`
		]);
		expect(http.totalRequests).toBe(ASSIGNMENT_LIST_COST);
		expect(list.filter).toBe('AllYear');
		// past first, the upcoming copy of 1001 is dropped
		expect(list.items.map((it) => it.id)).toEqual(['1001', '1002', '1003', '1004', '1005', '2001']);
	});

	it('reports the filter as the account left it', async () => {
		const http = new HttpClient({
			fetch: fakeSkyward([], listScreen('Current')),
			jar: new CookieJar()
		});
		expect((await fetchAssignmentList(http, PLANO_ISD)).filter).toBe('Current');
	});

	it('works without an upcoming grid', async () => {
		const seen: string[] = [];
		const screen = listScreen('AllYear', [LIST_KEYS.past]);
		const http = new HttpClient({ fetch: fakeSkyward(seen, screen), jar: new CookieJar() });
		expect((await fetchAssignmentList(http, PLANO_ISD)).items).toHaveLength(5);
		expect(seen).toHaveLength(3);
	});

	it('fails as a parse error when the past grid is missing', async () => {
		const http = new HttpClient({
			fetch: fakeSkyward([], listScreen('AllYear', [])),
			jar: new CookieJar()
		});
		await expect(fetchAssignmentList(http, PLANO_ISD)).rejects.toMatchObject({ kind: 'parse' });
	});
});
