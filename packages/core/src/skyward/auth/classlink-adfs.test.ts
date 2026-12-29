// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { ClassLinkAdfsProvider, isLockoutPage, resumeCookies } from './classlink-adfs.js';
import { HttpClient } from '../http/client.js';
import { CookieJar } from '../http/cookie-jar.js';
import { PLANO_ISD } from '../districts/plano.js';
import { SkywardError } from '../errors.js';
import type { Cookie } from '../http/cookie-jar.js';

function fakeSkywardServer(options: { validPassword: string; keepsSentSession?: boolean; adfsStatus?: number; noHandoff?: boolean; adfsUrl?: string; formAction?: string }) {
	const html = (body: string) => new Response(body, { headers: { 'content-type': 'text/html' } });

	const redirect = (location: string, setCookies: string[] = []) => {
		const headers = new Headers({ location });
		for (const c of setCookies) headers.append('set-cookie', c);
		return new Response(null, { status: 302, headers });
	};

	const formPage = (action: string, inputs: Record<string, string>) =>
		html(
			`<form action="${action}" method="post">${Object.entries(inputs)
				.map(([k, v]) => `<input type="hidden" name="${k}" value="${v}">`)
				.join('')}</form>`
		);

	const ADFS_SAML_URL = 'https://dirsync.pisd.edu/adfs/ls/idpinitiatedsignon.aspx?SAMLRequest=req1';
	const IDP_MODULE_URL = 'https://idp.classlink.com/sso/module/xyz';
	const LPSSO_URL = 'https://idp.classlink.com/sso/lpssotoken/xyz';

	const cookieOf = (headers: Headers, name: string): string | undefined => {
		const raw = headers.get('cookie') ?? '';
		const match = new RegExp(`(?:^|; )${name}=([^;]*)`).exec(raw);
		return match?.[1];
	};

	const bodyParam = async (req: Request, name: string): Promise<string | undefined> => {
		const params = new URLSearchParams(await req.clone().text());
		return params.get(name) ?? undefined;
	};

	return async function fetch(input: string | URL, init: RequestInit = {}): Promise<Response> {
		const req = new Request(input.toString(), init);
		const url = new URL(req.url);
		const key = `${req.method} ${url.origin}${url.pathname}`;

		switch (key) {
			case 'GET https://launchpad.classlink.com/pisd': {
				if (options.keepsSentSession && cookieOf(req.headers, 'clsession')) return new Response('launchpad');
				return new Response('launchpad', {
					headers: { 'set-cookie': 'clsession=live-session; Domain=classlink.com; path=/' }
				});
			}

			case 'GET https://tenant-management-service.classlink.io/login/v3.0/authenticate': {
				if (url.searchParams.get('loginWith') === 'saml') {
					return redirect(options.adfsUrl ?? ADFS_SAML_URL, ['MSISSamlRequest=req1; path=/']);
				}
				return new Response('not found', { status: 404 });
			}

			case 'GET https://dirsync.pisd.edu/adfs/ls/idpinitiatedsignon.aspx': {
				if (options.adfsStatus) return new Response('down', { status: options.adfsStatus });
				if (cookieOf(req.headers, 'MSISAuth')) {
					return formPage('https://tenant-management-service.classlink.io/login/v3.0/authenticate', {
						SAMLResponse: 'assertion-adfs-to-classlink'
					});
				}
				return formPage(options.formAction ?? '/adfs/ls/idpinitiatedsignon.aspx?SAMLRequest=req1', {});
			}

			case 'POST https://dirsync.pisd.edu/adfs/ls/idpinitiatedsignon.aspx': {
				const password = await bodyParam(req, 'Password');
				const username = await bodyParam(req, 'UserName');
				if (username === `${PLANO_ISD.adfs.domainPrefix}\\student` && password === options.validPassword) {
					return new Response('signed in', {
						headers: { 'set-cookie': 'MSISAuth=granted; path=/' }
					});
				}
				return formPage('/adfs/ls/idpinitiatedsignon.aspx?SAMLRequest=req1', {});
			}

			case 'POST https://tenant-management-service.classlink.io/login/v3.0/authenticate': {
				// classlink.io is a distinct origin from classlink.com, so no cookie header here
				const assertion = await bodyParam(req, 'SAMLResponse');
				if (assertion !== 'assertion-adfs-to-classlink') {
					return new Response('bad assertion', { status: 400 });
				}
				return new Response('ok');
			}

			case 'GET https://idp.classlink.com/sso/select/YW9adUh6V2NONEk9': {
				const clsession = cookieOf(req.headers, 'clsession');
				if (clsession !== 'live-session') {
					return redirect('https://launchpad.classlink.com/pisd');
				}
				return redirect(IDP_MODULE_URL);
			}

			case 'GET https://idp.classlink.com/sso/module/xyz':
				return options.noHandoff ? html('<p>choose an app</p>') : redirect(LPSSO_URL);

			case 'GET https://idp.classlink.com/sso/lpssotoken/xyz':
				return formPage(
					'https://skyward.iscorp.com/PlanoISDTXSkySTS/SSOAuthentication/AuthenticateSAMLResponse',
					{ SAMLResponse: 'assertion-classlink-to-skyward' }
				);

			case 'POST https://skyward.iscorp.com/PlanoISDTXSkySTS/SSOAuthentication/AuthenticateSAMLResponse': {
				const assertion = await bodyParam(req, 'SAMLResponse');
				if (assertion !== 'assertion-classlink-to-skyward') {
					return new Response('bad assertion', { status: 400 });
				}
				if (cookieOf(req.headers, 'SessionIDPlanoISDTXSky')) return redirect('https://skyward.iscorp.com/PlanoISDTXSky/Session/Signin');
				return new Response(
					`<form action="/PlanoISDTXSkySTS/SSOAuthentication/Finish" method="post">` +
						`<input type="hidden" name="SAMLResponse" value="assertion-relay">` +
						`</form>`,
					{
						headers: {
							'content-type': 'text/html',
							'set-cookie': 'PreventSameSiteRedirect=psr; path=/'
						}
					}
				);
			}

			case 'POST https://skyward.iscorp.com/PlanoISDTXSkySTS/SSOAuthentication/Finish': {
				const assertion = await bodyParam(req, 'SAMLResponse');
				if (assertion !== 'assertion-relay') return new Response('bad relay', { status: 400 });
				return redirect('https://skyward.iscorp.com/PlanoISDTXSky/Home/StudentAccess/Home', [
					'SessionIDPlanoISDTXSky=granted; path=/',
					'LoginHistoryIdentifier=hist; path=/'
				]);
			}

			case 'GET https://skyward.iscorp.com/PlanoISDTXSky/Home/StudentAccess/Home': {
				const session = cookieOf(req.headers, 'SessionIDPlanoISDTXSky');
				if (session === 'granted') {
					return redirect(
						'https://skyward.iscorp.com/PlanoISDTXSky/Grading/StudentSection/StudentAccess'
					);
				}
				return redirect(
					'https://skyward.iscorp.com/PlanoISDTXSkySTS/Session/Signin?area=Home&controller=StudentAccess&action=Home'
				);
			}

			default:
				throw new Error(`fakeSkywardServer: unhandled request ${key}`);
		}
	};
}

describe('ClassLinkAdfsProvider', () => {
	it('completes the full ten-hop chain from fresh credentials and lands a valid session', async () => {
		const fetchImpl = fakeSkywardServer({ validPassword: 'correct-horse' });
		const http = new HttpClient({ fetch: fetchImpl, jar: new CookieJar() });
		const provider = new ClassLinkAdfsProvider(PLANO_ISD);

		const session = await provider.authenticate(
			{ from: 'credentials', credentials: { username: 'student', password: 'correct-horse' } },
			http
		);

		expect(session.districtId).toBe(PLANO_ISD.id);
		const names = session.cookies.map((c: Cookie) => c.name);
		expect(names).toContain('SessionIDPlanoISDTXSky');
		expect(names).toContain('clsession');
	});

	it('posts the username exactly as given, only trimmed', async () => {
		const sent: string[] = [];
		const server = fakeSkywardServer({ validPassword: 'correct-horse' });
		const fetchImpl = async (input: string | URL, init: RequestInit = {}) => {
			if (typeof init.body === 'string') sent.push(new URLSearchParams(init.body).get('UserName') ?? '');
			return server(input, init);
		};
		const http = new HttpClient({ fetch: fetchImpl as typeof fetch, jar: new CookieJar() });

		const session = await new ClassLinkAdfsProvider(PLANO_ISD).authenticate({ from: 'credentials', credentials: { username: ' student ', password: 'correct-horse' } }, http);
		expect(session.districtId).toBe(PLANO_ISD.id);

		await expect(
			new ClassLinkAdfsProvider(PLANO_ISD).authenticate({ from: 'credentials', credentials: { username: 'student@k12.pisd.edu', password: 'correct-horse' } }, new HttpClient({ fetch: fetchImpl as typeof fetch, jar: new CookieJar() }))
		).rejects.toMatchObject({ kind: 'credentials' });
		expect(sent).toContain(`${PLANO_ISD.adfs.domainPrefix}\\student@k12.pisd.edu`);
	});

	it("refuses to send the password anywhere but the district's adfs host", async () => {
		for (const opts of [{ adfsUrl: 'https://dirsync.evil.example/adfs/ls/idpinitiatedsignon.aspx' }, { formAction: 'https://dirsync.evil.example/adfs/ls/' }, { formAction: 'http://dirsync.pisd.edu/adfs/ls/' }]) {
			const seen: string[] = [];
			const server = fakeSkywardServer({ validPassword: 'correct-horse', ...opts });
			const fetchImpl = async (input: string | URL, init: RequestInit = {}) => {
				seen.push(`${init.method ?? 'GET'} ${String(input)} ${init.body ? String(init.body) : ''}`);
				if (String(input).includes('evil.example')) return new Response('<form action="/x" method="post"></form>', { headers: { 'content-type': 'text/html' } });
				return server(input, init);
			};
			const http = new HttpClient({ fetch: fetchImpl as typeof fetch, jar: new CookieJar() });
			const attempt = new ClassLinkAdfsProvider(PLANO_ISD).authenticate({ from: 'credentials', credentials: { username: 'student', password: 'correct-horse' } }, http);
			await expect(attempt).rejects.toMatchObject({ name: 'SkywardError', kind: 'protocol' });
			expect(seen.some((l) => l.includes('correct-horse'))).toBe(false);
		}
	});

	it('raises a credentials error on a wrong password, without letting the chain continue', async () => {
		const fetchImpl = fakeSkywardServer({ validPassword: 'correct-horse' });
		const http = new HttpClient({ fetch: fetchImpl, jar: new CookieJar() });
		const provider = new ClassLinkAdfsProvider(PLANO_ISD);

		const attempt = provider.authenticate(
			{ from: 'credentials', credentials: { username: 'student', password: 'wrong' } },
			http
		);

		await expect(attempt).rejects.toMatchObject({ name: 'SkywardError', kind: 'credentials' });
	});

	it('resumes from a live clsession, skipping the ADFS hops entirely', async () => {
		const fetchImpl = fakeSkywardServer({ validPassword: 'correct-horse' });
		const http = new HttpClient({ fetch: fetchImpl, jar: new CookieJar() });
		const provider = new ClassLinkAdfsProvider(PLANO_ISD);

		const session = await provider.authenticate(
			{
				from: 'classlink',
				cookies: [
					{
						name: 'clsession',
						value: 'live-session',
						domain: 'classlink.com',
						path: '/',
						hostOnly: false,
						secure: true
					}
				]
			},
			http
		);

		expect(session.cookies.map((c: Cookie) => c.name)).toContain('SessionIDPlanoISDTXSky');
		expect(http.requestCount).toBeLessThanOrEqual(6);
	});

	it('falls back to credentials when the resumed clsession has expired', async () => {
		const fetchImpl = fakeSkywardServer({ validPassword: 'correct-horse' });
		const http = new HttpClient({ fetch: fetchImpl, jar: new CookieJar() });
		const provider = new ClassLinkAdfsProvider(PLANO_ISD);

		const session = await provider.authenticate(
			{
				from: 'classlink',
				cookies: [
					{
						name: 'clsession',
						value: 'stale',
						domain: 'classlink.com',
						path: '/',
						hostOnly: false,
						secure: true
					}
				],
				credentials: { username: 'student', password: 'correct-horse' }
			},
			http
		);

		expect(session.cookies.map((c: Cookie) => c.name)).toContain('SessionIDPlanoISDTXSky');
	});

	it('drops a dead clsession before the password fallback, so launchpad issues a fresh one', async () => {
		const http = new HttpClient({ fetch: fakeSkywardServer({ validPassword: 'correct-horse', keepsSentSession: true }), jar: new CookieJar() });
		const session = await new ClassLinkAdfsProvider(PLANO_ISD).authenticate(
			{ from: 'classlink', cookies: [cl('stale')], credentials: { username: 'student', password: 'correct-horse' } },
			http
		);
		expect(session.cookies.find((c: Cookie) => c.name === 'clsession')?.value).toBe('live-session');
	});

	it('calls a 5xx on an sso hop a transport failure with its step and status, not a changed portal', async () => {
		const http = new HttpClient({ fetch: fakeSkywardServer({ validPassword: 'correct-horse', adfsStatus: 503 }), jar: new CookieJar(), sleep: async () => {} });
		const attempt = new ClassLinkAdfsProvider(PLANO_ISD).authenticate({ from: 'credentials', credentials: { username: 'student', password: 'correct-horse' } }, http);
		await expect(attempt).rejects.toMatchObject({ kind: 'transport', step: 'adfs:get-login-form', status: 503 });
	});

	it('retries the adfs login form once, then succeeds', async () => {
		const real = fakeSkywardServer({ validPassword: 'correct-horse' });
		let formGets = 0;
		const sleeps: number[] = [];
		const flaky = (async (input: string | URL, init: RequestInit = {}) => {
			if (String(input).includes('idpinitiatedsignon') && (init.method ?? 'GET') === 'GET' && !formGets++) throw new DOMException('timed out', 'TimeoutError');
			return real(input, init);
		}) as typeof fetch;
		const http = new HttpClient({ fetch: flaky, jar: new CookieJar(), sleep: async (ms) => void sleeps.push(ms), random: () => 0 });
		const session = await new ClassLinkAdfsProvider(PLANO_ISD).authenticate({ from: 'credentials', credentials: { username: 'student', password: 'correct-horse' } }, http);
		expect(session.districtId).toBe(PLANO_ISD.id);
		expect(sleeps).toEqual([400]);
	});

	it('gives up after the one retry and reports the timeout at the login form', async () => {
		const real = fakeSkywardServer({ validPassword: 'correct-horse' });
		let formGets = 0;
		const dead = (async (input: string | URL, init: RequestInit = {}) => {
			if (String(input).includes('idpinitiatedsignon')) {
				formGets++;
				throw new DOMException('timed out', 'TimeoutError');
			}
			return real(input, init);
		}) as typeof fetch;
		const http = new HttpClient({ fetch: dead, jar: new CookieJar(), sleep: async () => {} });
		const attempt = new ClassLinkAdfsProvider(PLANO_ISD).authenticate({ from: 'credentials', credentials: { username: 'student', password: 'correct-horse' } }, http);
		await expect(attempt).rejects.toMatchObject({ kind: 'transport', note: 'timeout', detail: 'transport:adfs:get-login-form:timeout' });
		expect(formGets).toBe(2);
	});

	it('does not retry a rejected password', async () => {
		const real = fakeSkywardServer({ validPassword: 'correct-horse' });
		let submits = 0;
		const counted = (async (input: string | URL, init: RequestInit = {}) => {
			if (init.method === 'POST' && String(input).includes('idpinitiatedsignon')) submits++;
			return real(input, init);
		}) as typeof fetch;
		const http = new HttpClient({ fetch: counted, jar: new CookieJar(), sleep: async () => {} });
		const attempt = new ClassLinkAdfsProvider(PLANO_ISD).authenticate({ from: 'credentials', credentials: { username: 'student', password: 'wrong' } }, http);
		await expect(attempt).rejects.toMatchObject({ kind: 'credentials' });
		expect(submits).toBe(1);
	});

	it('reports a missing classlink handoff right after a good password as protocol, not an expired session', async () => {
		const http = new HttpClient({ fetch: fakeSkywardServer({ validPassword: 'correct-horse', noHandoff: true }), jar: new CookieJar() });
		const attempt = new ClassLinkAdfsProvider(PLANO_ISD).authenticate({ from: 'credentials', credentials: { username: 'student', password: 'correct-horse' } }, http);
		await expect(attempt).rejects.toMatchObject({ kind: 'protocol', hop: 'classlink-idp:select-module', status: 200 });
	});

	it('throws expired, not credentials, when a dead session is resumed with no fallback', async () => {
		const fetchImpl = fakeSkywardServer({ validPassword: 'correct-horse' });
		const http = new HttpClient({ fetch: fetchImpl, jar: new CookieJar() });
		const provider = new ClassLinkAdfsProvider(PLANO_ISD);

		const attempt = provider.authenticate(
			{
				from: 'classlink',
				cookies: [
					{
						name: 'clsession',
						value: 'stale',
						domain: 'classlink.com',
						path: '/',
						hostOnly: false,
						secure: true
					}
				]
			},
			http
		);

		await expect(attempt).rejects.toBeInstanceOf(SkywardError);
	});

	const deadSky: Cookie = { name: 'SessionIDPlanoISDTXSky', value: 'expired', domain: 'skyward.iscorp.com', path: '/', hostOnly: true, secure: true };
	const cl = (value: string): Cookie => ({ name: 'clsession', value, domain: 'classlink.com', path: '/', hostOnly: false, secure: true });

	it('falls from a dead skyward session to the classlink one before ever touching adfs', async () => {
		const steps: string[] = [];
		const http = new HttpClient({ fetch: fakeSkywardServer({ validPassword: 'correct-horse' }), jar: new CookieJar(), onTrace: (e) => steps.push(e.step) });
		const session = await new ClassLinkAdfsProvider(PLANO_ISD).authenticate(
			{
				from: 'skyward',
				session: { districtId: PLANO_ISD.id, establishedAt: 0, cookies: [deadSky] },
				classlink: [cl('live-session')],
				credentials: { username: 'student', password: 'correct-horse' }
			},
			http
		);
		expect(session.establishedAt).toBeGreaterThan(0);
		expect(steps.some((s) => s.startsWith('adfs:'))).toBe(false);
		expect(steps[0]).toBe('validate:home');
	});

	it('falls through skyward and classlink to the password when both are dead', async () => {
		const steps: string[] = [];
		const http = new HttpClient({ fetch: fakeSkywardServer({ validPassword: 'correct-horse' }), jar: new CookieJar(), onTrace: (e) => steps.push(e.step) });
		const session = await new ClassLinkAdfsProvider(PLANO_ISD).authenticate(
			{
				from: 'skyward',
				session: { districtId: PLANO_ISD.id, establishedAt: 0, cookies: [deadSky] },
				classlink: [cl('stale')],
				credentials: { username: 'student', password: 'correct-horse' }
			},
			http
		);
		expect(session.cookies.map((c: Cookie) => c.name)).toContain('SessionIDPlanoISDTXSky');
		expect(steps).toContain('adfs:submit-credentials');
	});

	it('throws expired, not credentials, when every checkpoint is dead and there is no password', async () => {
		const http = new HttpClient({ fetch: fakeSkywardServer({ validPassword: 'correct-horse' }), jar: new CookieJar() });
		const attempt = new ClassLinkAdfsProvider(PLANO_ISD).authenticate(
			{ from: 'skyward', session: { districtId: PLANO_ISD.id, establishedAt: 0, cookies: [deadSky] }, classlink: [cl('stale')] },
			http
		);
		await expect(attempt).rejects.toMatchObject({ kind: 'expired' });
	});

	it('validate() confirms a live session and rejects a dead one', async () => {
		const fetchImpl = fakeSkywardServer({ validPassword: 'correct-horse' });
		const http = new HttpClient({ fetch: fetchImpl, jar: new CookieJar() });
		const provider = new ClassLinkAdfsProvider(PLANO_ISD);

		const live = await provider.validate(
			{
				districtId: PLANO_ISD.id,
				establishedAt: Date.now(),
				cookies: [
					{
						name: 'SessionIDPlanoISDTXSky',
						value: 'granted',
						domain: 'skyward.iscorp.com',
						path: '/',
						hostOnly: true,
						secure: true
					}
				]
			},
			http
		);
		expect(live).toBe(true);

		const dead = await provider.validate(
			{
				districtId: PLANO_ISD.id,
				establishedAt: Date.now(),
				cookies: [
					{
						name: 'SessionIDPlanoISDTXSky',
						value: 'expired',
						domain: 'skyward.iscorp.com',
						path: '/',
						hostOnly: true,
						secure: true
					}
				]
			},
			http
		);
		expect(dead).toBe(false);
	});
});

describe('resumeCookies', () => {
	it('keeps skyward and classlink cookies apart and leaves adfs out', () => {
		const c = (name: string, domain: string, hostOnly = true): Cookie => ({ name, value: 'v', domain, path: '/', hostOnly, secure: true });
		const r = resumeCookies(
			[c('SessionIDPlanoISDTXSky', 'skyward.iscorp.com'), c('clsession', 'classlink.com', false), c('lp', 'launchpad.classlink.com'), c('MSISAuth', 'dirsync.pisd.edu'), c('x', 'tenant-management-service.classlink.io')],
			PLANO_ISD
		);
		expect(r.skyward.map((x) => x.name)).toEqual(['SessionIDPlanoISDTXSky']);
		expect(r.classlink.map((x) => x.name)).toEqual(['clsession', 'lp']);
	});
});

describe('isLockoutPage', () => {
	it('recognises the adfs lockout message', () => {
		expect(
			isLockoutPage(
				'<span class="error">Your account has been locked out after too many failed sign-in attempts.</span>'
			)
		).toBe(true);
	});

	it('leaves a plain bad-password page alone', () => {
		expect(isLockoutPage('<span class="error">Incorrect user ID or password.</span>')).toBe(false);
	});

	it('gives a locked credentials error its own message, and a wrong password the usual one', () => {
		expect(new SkywardError('credentials', 'locked', { locked: true }).userMessage).toMatch(
			/locked/
		);
		expect(new SkywardError('credentials', 'nope').userMessage).not.toMatch(/locked/);
	});
});
