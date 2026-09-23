// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { HttpClient } from './client.js';
import { CookieJar } from './cookie-jar.js';

const ok = (async () => new Response('ok')) as typeof fetch;

const client = (maxRequests?: number) =>
	new HttpClient({ jar: new CookieJar(), fetch: ok, ...(maxRequests ? { maxRequests } : {}) });

describe('HttpClient request counting', () => {
	it('counts overlapping requests toward the total, so a concurrent burst is still budgeted', async () => {
		const http = client();
		await Promise.all([1, 2, 3].map((n) => http.request(`https://example.test/${n}`, { step: 'burst' })));
		expect(http.totalRequests).toBe(3);
	});

	it('resets the per-operation count without touching the total', async () => {
		const http = client();
		await http.request('https://example.test/a', { step: 'a' });
		http.beginOperation();
		expect(http.requestCount).toBe(0);
		expect(http.totalRequests).toBe(1);
	});

	it('throws once one operation goes past its budget, like a redirect chain that loops', async () => {
		const http = client(2);
		await http.request('https://example.test/a', { step: 'a' });
		await http.request('https://example.test/b', { step: 'b' });
		await expect(http.request('https://example.test/c', { step: 'c' })).rejects.toMatchObject({
			name: 'SkywardError',
			kind: 'transport'
		});
	});

	it('gives the next operation a fresh budget', async () => {
		const http = client(1);
		await http.request('https://example.test/a', { step: 'a' });
		http.beginOperation();
		await expect(http.request('https://example.test/b', { step: 'b' })).resolves.toMatchObject({ status: 200 });
	});
});
