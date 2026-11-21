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

	it('tags an exhausted budget so it reads apart from a network failure', async () => {
		const http = client(1);
		await http.request('https://example.test/a', { step: 'a' });
		await expect(http.request('https://example.test/b', { step: 'b' })).rejects.toMatchObject({ step: 'b', note: 'budget' });
	});

	it('gives the next operation a fresh budget', async () => {
		const http = client(1);
		await http.request('https://example.test/a', { step: 'a' });
		http.beginOperation();
		await expect(http.request('https://example.test/b', { step: 'b' })).resolves.toMatchObject({ status: 200 });
	});
});

describe('HttpClient failure tagging', () => {
	const answer = (res: () => Response) => new HttpClient({ jar: new CookieJar(), fetch: (async () => res()) as typeof fetch });

	it('turns a 429 into rate-limited instead of a page nobody can parse', async () => {
		const http = answer(() => new Response('slow down', { status: 429 }));
		await expect(http.request('https://example.test/a', { step: 'adfs:submit-credentials' })).rejects.toMatchObject({ kind: 'rate-limited', status: 429, step: 'adfs:submit-credentials' });
	});

	it('flags a cloudflare bot challenge on a district host', async () => {
		const http = answer(() => new Response('just a moment', { status: 403, headers: { 'cf-mitigated': 'challenge' } }));
		await expect(http.request('https://example.test/a', { step: 'classlink:establish-session' })).rejects.toMatchObject({ kind: 'transport', status: 403, note: 'challenge' });
	});

	it('keeps the step on a timeout so analytics can say which hop hung', async () => {
		const http = new HttpClient({
			jar: new CookieJar(),
			fetch: (async () => {
				throw new DOMException('timed out', 'TimeoutError');
			}) as typeof fetch
		});
		await expect(http.request('https://example.test/a', { step: 'adfs:get-saml-response' })).rejects.toMatchObject({ kind: 'transport', step: 'adfs:get-saml-response', note: 'timeout' });
	});
});

describe('HttpClient retry', () => {
	const rig = (replies: Array<() => Response>) => {
		const calls: number[] = [];
		const sleeps: number[] = [];
		const http = new HttpClient({
			jar: new CookieJar(),
			sleep: async (ms) => void sleeps.push(ms),
			random: () => 0.5,
			fetch: (async () => {
				const f = replies[calls.length];
				calls.push(1);
				return f!();
			}) as typeof fetch
		});
		return { http, calls, sleeps };
	};

	it('retries once after a jittered delay on a 5xx, then returns the good reply', async () => {
		const { http, calls, sleeps } = rig([() => new Response('', { status: 503 }), () => new Response('ok')]);
		const res = await http.request('https://example.test/a', { step: 'adfs:get-login-form', retry: true });
		expect(res.body).toBe('ok');
		expect(calls).toHaveLength(2);
		expect(sleeps).toEqual([700]);
	});

	it('does not retry unless asked', async () => {
		const { http, calls } = rig([() => new Response('', { status: 503 }), () => new Response('ok')]);
		const res = await http.request('https://example.test/a', { step: 'adfs:get-login-form' });
		expect(res.status).toBe(503);
		expect(calls).toHaveLength(1);
	});

	it('uses the per-request timeout in the error', async () => {
		const { http } = rig([
			() => {
				throw new DOMException('timed out', 'TimeoutError');
			}
		]);
		await expect(http.request('https://example.test/a', { step: 'adfs:get-login-form', timeoutMs: 1234 })).rejects.toThrow(/1234ms/);
	});
});
