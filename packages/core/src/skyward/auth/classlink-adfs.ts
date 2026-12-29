// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import type { AuthProvider } from './provider.js';
import type { DistrictConfig } from '../districts/types.js';
import { appUrl, stsUrl } from '../districts/types.js';
import { HttpClient, type HttpResponse } from '../http/client.js';
import { CookieJar, type Cookie } from '../http/cookie-jar.js';
import { parseHtml, requireFormAction, requireInputValue } from '../parse/dom.js';
import { SkywardError, type SkywardErrorKind } from '../errors.js';
import type { AuthStart, SkywardCredentials, SkywardSession } from '../session.js';

// adfs answers a locked account with its own inline message instead of the usual bad-password one
const LOCKED_OUT = /account (?:has been|is) locked|locked out|too many (?:failed )?(?:login|sign-?in) attempts/i;

export const isLockoutPage = (html: string): boolean => LOCKED_OUT.test(html);

// transport and rate limits would fail the password path too, so those aren't worth a second chain
const RESUME_FALLBACK: ReadonlySet<SkywardErrorKind> = new Set(['expired', 'protocol', 'parse']);

// a 5xx on any hop is that service being down, not a portal that changed shape
function up(res: HttpResponse, step: string): HttpResponse {
	if (res.status >= 500) throw new SkywardError('transport', `HTTP ${res.status} at step "${step}".`, { step, status: res.status });
	return res;
}

// adfs stalls past 20s under load, fail fast and retry once
const ADFS_FORM_TIMEOUT_MS = 12_000;

function httpsHost(url: string): string | null {
	try {
		const u = new URL(url);
		return u.protocol === 'https:' ? u.host : null;
	} catch {
		return null;
	}
}

const onHost = (c: Cookie, host: string): boolean => c.domain === host || (!c.hostOnly && host.endsWith(`.${c.domain}`));

// splits a jar into what a later run can resume from; adfs cookies are left out, nothing resumes from them
// and they would only widen what a leaked checkpoint opens
export function resumeCookies(cookies: readonly Cookie[], district: DistrictConfig): { skyward: Cookie[]; classlink: Cookie[] } {
	return {
		skyward: cookies.filter((c) => onHost(c, district.skyward.host)),
		classlink: cookies.filter((c) => c.domain === 'classlink.com' || c.domain.endsWith('.classlink.com'))
	};
}

// classlink -> adfs -> classlink idp -> skyward skysts, ten http hops total
export class ClassLinkAdfsProvider implements AuthProvider {
	readonly district: DistrictConfig;

	constructor(district: DistrictConfig) {
		this.district = district;
	}

	async authenticate(start: AuthStart, http: HttpClient): Promise<SkywardSession> {
		http.beginOperation();
		if (start.from === 'skyward') {
			if (await this.validate(start.session, http)) return start.session;
			// killed or idled out, the next checkpoint down is classlink, then the password
			if (start.classlink?.some((c) => c.name === 'clsession')) return this.#resumeClassLink(start.classlink, start.credentials, http);
			if (!start.credentials) {
				throw new SkywardError('expired', 'Skyward session expired and no credentials were supplied to re-authenticate.', { step: 'resume' });
			}
			return this.#login(start.credentials, http);
		}
		if (start.from === 'classlink') return this.#resumeClassLink(start.cookies, start.credentials, http);
		return this.#login(start.credentials, http);
	}

	async validate(session: SkywardSession, http: HttpClient): Promise<boolean> {
		http.jar.loadFrom(session.cookies);
		const res = up(await http.request(appUrl(this.district, '/Home/StudentAccess/Home'), { step: 'validate:home' }), 'validate:home');
		if (res.status !== 302 || !res.location) return false;
		return this.#redirectsIntoApp(res.location);
	}

	// the dead-session signin url also contains "StudentAccess", so match path prefix, not substring
	#redirectsIntoApp(location: string): boolean {
		let target: URL;
		try {
			target = new URL(location);
		} catch {
			return false;
		}
		const { appPath, stsPath } = this.district.skyward;
		const underApp = target.pathname === appPath || target.pathname.startsWith(`${appPath}/`);
		const underSts = target.pathname === stsPath || target.pathname.startsWith(`${stsPath}/`);
		return underApp && !underSts;
	}

	async #login(credentials: SkywardCredentials, http: HttpClient): Promise<SkywardSession> {
		// a dead clsession left over from a failed resume would pass the fresh-session check below
		http.jar.dropHost('launchpad.classlink.com');
		http.jar.dropHost('idp.classlink.com');
		await this.#loginViaAdfs(credentials, http);
		return this.#fromClassLinkSession(http, true);
	}

	async #resumeClassLink(cookies: readonly Cookie[], credentials: SkywardCredentials | undefined, http: HttpClient): Promise<SkywardSession> {
		http.jar.loadFrom(cookies);
		if (!http.jar.get('clsession')) {
			if (credentials) return this.#login(credentials, http);
			throw new SkywardError('protocol', 'from: "classlink" resume was given no clsession cookie.', { step: 'resume' });
		}
		try {
			return await this.#fromClassLinkSession(http);
		} catch (err) {
			// a stale classlink session can break anywhere in the skyward handoff, not only at module select
			if (!credentials || !(err instanceof SkywardError) || !RESUME_FALLBACK.has(err.kind)) throw err;
			return this.#login(credentials, http);
		}
	}

	async #loginViaAdfs(credentials: SkywardCredentials, http: HttpClient): Promise<string> {
		const launch = up(await http.request(`https://launchpad.classlink.com${this.district.classlink.launchpadPath}`, { step: 'classlink:establish-session' }), 'classlink:establish-session');
		if (!http.jar.get('clsession')) {
			throw new SkywardError('protocol', 'ClassLink did not issue an initial clsession.', {
				step: 'classlink:establish-session',
				status: launch.status
			});
		}

		const entryUrl = `https://tenant-management-service.classlink.io/login/v3.0/authenticate?code=${this.district.classlink.tenantCode}&loginWith=saml`;

		const entry = up(await http.request(entryUrl, { step: 'classlink:entry' }), 'classlink:entry');
		if (!entry.location) {
			throw new SkywardError('protocol', `Expected a redirect at step "classlink:entry" but got HTTP ${entry.status}.`, {
				step: 'classlink:entry',
				status: entry.status
			});
		}
		const adfsSamlUrl = this.#onAdfs(entry.location, 'classlink:entry');

		const loginPage = up(await http.request(adfsSamlUrl, { step: 'adfs:get-login-form', timeoutMs: ADFS_FORM_TIMEOUT_MS, retry: true }), 'adfs:get-login-form');
		const loginDoc = parseHtml(loginPage.body);
		const action = requireFormAction(loginDoc, {
			step: 'adfs:get-login-form',
			what: 'the ADFS login form',
			html: loginPage.body,
			status: loginPage.status
		});

		const postUrl = this.#onAdfs(new URL(action, adfsSamlUrl).toString(), 'adfs:get-login-form');
		const submit = up(
			await http.request(postUrl, {
				step: 'adfs:submit-credentials',
				form: {
					UserName: `${this.district.adfs.domainPrefix}\\${credentials.username.trim()}`,
					Password: credentials.password,
					AuthMethod: 'FormsAuthentication'
				}
			}),
			'adfs:submit-credentials'
		);

		if (!http.jar.get('MSISAuth')) {
			const locked = isLockoutPage(submit.body);
			// adfs re-renders the login form with an inline error instead of a distinct http status
			throw new SkywardError('credentials', locked ? 'ADFS says the account is locked.' : 'ADFS rejected the username or password.', {
				step: 'adfs:submit-credentials',
				status: submit.status,
				...(locked ? { locked: true } : {})
			});
		}

		const assertionPage = up(await http.request(adfsSamlUrl, { step: 'adfs:get-saml-response' }), 'adfs:get-saml-response');
		const doc = parseHtml(assertionPage.body);
		const saml = requireInputValue(doc, 'SAMLResponse', {
			step: 'adfs:get-saml-response',
			what: 'the ADFS SAMLResponse',
			html: assertionPage.body,
			status: assertionPage.status
		});

		const consumeRes = up(
			await http.request(`https://tenant-management-service.classlink.io/login/v3.0/authenticate?code=${this.district.classlink.tenantCode}`, {
				step: 'classlink:consume-adfs-assertion',
				form: { SAMLResponse: saml, RelayState: 'e30' }
			}),
			'classlink:consume-adfs-assertion'
		);

		// the redirect this returns must actually be followed, or stage b dead-ends on classlink's login page
		if (consumeRes.location) {
			up(await http.follow(consumeRes.location, { step: 'classlink:finalize-session' }), 'classlink:finalize-session');
		}

		const clsession = http.jar.get('clsession');
		if (!clsession) {
			throw new SkywardError(
				'protocol',
				'ClassLink lost the clsession after the ADFS assertion was submitted.',
				{ step: 'classlink:consume-adfs-assertion', status: consumeRes.status }
			);
		}
		return clsession;
	}

	// the password only ever goes to the district's own adfs, whatever classlink or the form point at
	#onAdfs(url: string, step: string): string {
		if (httpsHost(url) !== this.district.adfs.host) throw new SkywardError('protocol', `Unexpected ADFS host at step "${step}".`, { step });
		return url;
	}

	async #fromClassLinkSession(http: HttpClient, fresh = false): Promise<SkywardSession> {
		// skysts answers dead cookies with a bare 302, not its relay form
		http.jar.dropHost(this.district.skyward.host);

		const moduleUrl = `https://idp.classlink.com/sso/select/${this.district.classlink.idpModuleSelector}`;

		const lpssoPage = up(await http.follow(moduleUrl, { step: 'classlink-idp:select-module' }), 'classlink-idp:select-module');

		const doc = parseHtml(lpssoPage.body);
		let skywardSaml: string;
		try {
			skywardSaml = requireInputValue(doc, 'SAMLResponse', {
				step: 'classlink-idp:select-module',
				what: 'the ClassLink-to-Skyward SAMLResponse',
				html: lpssoPage.body,
				status: lpssoPage.status
			});
		} catch (err) {
			// dead clsession lands back on classlink's login page as a plain 200, so the
			// absence of a SAMLResponse is the only reliable signal, not the hostname
			if (err instanceof SkywardError && err.kind === 'parse') {
				// right after a good password nothing has had time to expire, classlink stopped short
				throw new SkywardError(
					fresh ? 'protocol' : 'expired',
					fresh ? 'ClassLink did not hand off to Skyward after sign-in.' : 'ClassLink session (clsession) is no longer valid.',
					{ step: 'classlink-idp:select-module', status: lpssoPage.status }
				);
			}
			throw err;
		}

		const stsRes1 = up(
			await http.request(stsUrl(this.district, '/SSOAuthentication/AuthenticateSAMLResponse'), {
				step: 'sts:authenticate-saml-response',
				form: { SAMLResponse: skywardSaml, method: 'POST' },
				origin: 'https://idp.classlink.com',
				referer: 'https://idp.classlink.com/'
			}),
			'sts:authenticate-saml-response'
		);
		const doc2 = parseHtml(stsRes1.body);
		const action = requireFormAction(doc2, {
			step: 'sts:authenticate-saml-response',
			what: "Skyward's relay form",
			html: stsRes1.body,
			status: stsRes1.status
		});
		const relaySaml = requireInputValue(doc2, 'SAMLResponse', {
			step: 'sts:authenticate-saml-response',
			what: "Skyward's relay SAMLResponse",
			html: stsRes1.body,
			status: stsRes1.status
		});

		const finalUrl = new URL(action, stsRes1.url).toString();
		const sessRes = up(
			await http.request(finalUrl, {
				step: 'sts:finalize-session',
				form: { SAMLResponse: relaySaml, method: 'POST' }
			}),
			'sts:finalize-session'
		);

		const cookie = http.jar.get(this.district.skyward.sessionCookieName);
		if (!cookie || sessRes.status !== 302) {
			throw new SkywardError('protocol', 'Skyward did not issue a session cookie after the SkySTS handoff.', {
				step: 'sts:finalize-session',
				status: sessRes.status
			});
		}

		const session: SkywardSession = {
			districtId: this.district.id,
			cookies: http.jar.toJSON(),
			establishedAt: Date.now()
		};

		if (!(await this.validate(session, http))) {
			throw new SkywardError('protocol', 'Skyward issued a session cookie that does not validate.', {
				step: 'validate:home'
			});
		}

		return session;
	}
}

export function createClassLinkAdfsProvider(district: DistrictConfig): AuthProvider {
	return new ClassLinkAdfsProvider(district);
}

export async function loginWithCredentials(
	district: DistrictConfig,
	credentials: SkywardCredentials,
	httpOptions: ConstructorParameters<typeof HttpClient>[0] = {}
): Promise<{ session: SkywardSession; http: HttpClient }> {
	const http = new HttpClient({ jar: new CookieJar(), ...httpOptions });
	const provider = new ClassLinkAdfsProvider(district);
	const session = await provider.authenticate({ from: 'credentials', credentials }, http);
	return { session, http };
}
