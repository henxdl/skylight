// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { CookieJar } from './cookie-jar.js';
import { redactUrl } from '../../util/redact.js';
import { SkywardError } from '../errors.js';

// redirects are manual since fetch would eat the Location/Set-Cookie headers the chain runs on

// chrome on windows, districts' wafs treat obviously-scripted clients differently
const DEFAULT_USER_AGENT =
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36';

// adfs hop has taken over 20s even on success, so keep margin
const DEFAULT_TIMEOUT_MS = 35_000;
const RETRY_BASE_MS = 400;
const RETRY_JITTER_MS = 600;
const DEFAULT_MAX_REDIRECTS = 10;

// workers caps subrequests per invocation (50 free tier), so a runaway redirect loop fails loudly instead
const DEFAULT_MAX_REQUESTS = 40;

const MAX_BODY_BYTES = 8 * 1024 * 1024;

export interface HttpTraceEvent {
	step: string;
	method: string;
	url: string;
	status: number;
	location?: string;
	setCookies: string[];
	durationMs: number;
	bodyBytes: number;
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface HttpClientOptions {
	fetch?: FetchLike;
	jar?: CookieJar;
	userAgent?: string;
	timeoutMs?: number;
	sleep?: (ms: number) => Promise<void>;
	random?: () => number;
	maxRedirects?: number;
	maxRequests?: number;
	onTrace?: (event: HttpTraceEvent) => void;
}

export interface HttpResponse {
	status: number;
	headers: Headers;
	url: string;
	location: string | undefined;
	body: string;
	redirected: boolean;
	bytes?: Uint8Array;
}

export interface RequestOptions {
	step: string;
	headers?: Record<string, string>;
	form?: Record<string, string>;
	method?: string;
	referer?: string;
	origin?: string;
	// suppresses Upgrade-Insecure-Requests, which real browsers only send for top-level navigations
	xhr?: boolean;
	binary?: boolean;
	timeoutMs?: number;
	// one retry after a jittered delay on timeout, network error or 5xx, GETs only
	retry?: boolean;
}

export class HttpClient {
	readonly jar: CookieJar;
	readonly #fetch: FetchLike;
	readonly #userAgent: string;
	readonly #timeoutMs: number;
	readonly #sleep: (ms: number) => Promise<void>;
	readonly #random: () => number;
	readonly #maxRedirects: number;
	readonly #maxRequests: number;
	readonly #onTrace: ((event: HttpTraceEvent) => void) | undefined;
	#requestCount = 0;
	#total = 0;

	constructor(options: HttpClientOptions = {}) {
		this.jar = options.jar ?? new CookieJar();
		// unbound fetch throws "Illegal invocation" in some runtimes, gotta bind it
		this.#fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
		this.#userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
		this.#timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
		this.#sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
		this.#random = options.random ?? Math.random;
		this.#maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
		this.#maxRequests = options.maxRequests ?? DEFAULT_MAX_REQUESTS;
		this.#onTrace = options.onTrace;
	}

	get requestCount(): number {
		return this.#requestCount;
	}

	get totalRequests(): number {
		return this.#total;
	}

	beginOperation(): void {
		this.#requestCount = 0;
	}

	async request(url: string | URL, options: RequestOptions): Promise<HttpResponse> {
		this.#total++;
		if (++this.#requestCount > this.#maxRequests) {
			throw new SkywardError(
				'transport',
				`Request budget of ${this.#maxRequests} exhausted at step "${options.step}", ` +
					"the SSO chain is probably looping (or you've angered Skyward).",
				{ step: options.step, note: 'budget' }
			);
		}

		const target = new URL(url);
		const method = options.method ?? (options.form ? 'POST' : 'GET');

		const headers = new Headers({
			'User-Agent': this.#userAgent,
			Accept:
				'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
			'Accept-Language': 'en-US,en;q=0.9',
			...(options.xhr ? {} : { 'Upgrade-Insecure-Requests': '1' })
		});

		const cookieHdr = this.jar.headerFor(target);
		if (cookieHdr) headers.set('Cookie', cookieHdr);
		if (options.referer) headers.set('Referer', options.referer);
		if (options.origin) headers.set('Origin', options.origin);

		let body: string | undefined;
		if (options.form) {
			body = new URLSearchParams(options.form).toString();
			// real jquery form posts always carry this exact charset param (docs/qmlativ-data-access.md)
			headers.set('Content-Type', 'application/x-www-form-urlencoded; charset=UTF-8');
		}

		for (const [k, v] of Object.entries(options.headers ?? {})) headers.set(k, v);

		const started = Date.now();
		const timeoutMs = options.timeoutMs ?? this.#timeoutMs;
		const attempts = options.retry ? 2 : 1;
		let res!: Response;
		for (let attempt = 1; attempt <= attempts; attempt++) {
			const last = attempt === attempts;
			try {
				res = await this.#fetch(target.toString(), {
					method,
					headers,
					...(body === undefined ? {} : { body }),
					redirect: 'manual',
					signal: AbortSignal.timeout(timeoutMs)
				});
			} catch (cause) {
				const timedOut = cause instanceof Error && cause.name === 'TimeoutError';
				if (!last) {
					await this.#sleep(RETRY_BASE_MS + this.#random() * RETRY_JITTER_MS);
					continue;
				}
				throw new SkywardError(
					'transport',
					timedOut
						? `Timed out after ${timeoutMs}ms at step "${options.step}" (${redactUrl(target)}).`
						: `Network error at step "${options.step}" (${redactUrl(target)}).`,
					{ cause, step: options.step, note: timedOut ? 'timeout' : 'network' }
				);
			}
			if (res.status >= 500 && !last) {
				await res.body?.cancel().catch(() => {});
				await this.#sleep(RETRY_BASE_MS + this.#random() * RETRY_JITTER_MS);
				continue;
			}
			break;
		}

		this.jar.storeFromResponse(res, target);
		// cloudflare's bot check in front of a district host, the page behind it never loads
		if (res.headers.get('cf-mitigated') === 'challenge') {
			throw new SkywardError('transport', `Bot challenge at step "${options.step}".`, { step: options.step, status: res.status, note: 'challenge' });
		}
		if (res.status === 429) {
			throw new SkywardError('rate-limited', `HTTP 429 at step "${options.step}".`, { step: options.step, status: 429 });
		}

		let bytes: Uint8Array | undefined;
		let text = '';
		if (options.binary) {
			bytes = new Uint8Array(await res.arrayBuffer());
			if (bytes.length > 256 * 1024) {
				throw new SkywardError('protocol', `Binary response at step "${options.step}" is too large.`, { step: options.step });
			}
		} else {
			text = await readCappedText(res, options.step);
		}
		const locHdr = res.headers.get('location');
		const location = locHdr ? new URL(locHdr, target).toString() : undefined;

		this.#onTrace?.({
			step: options.step,
			method,
			url: redactUrl(target),
			status: res.status,
			...(location ? { location: redactUrl(location) } : {}),
			setCookies: res.headers.getSetCookie().map(cookieNameOf),
			durationMs: Date.now() - started,
			bodyBytes: text.length
		});

		return {
			status: res.status,
			headers: res.headers,
			url: target.toString(),
			location,
			body: text,
			redirected: location !== undefined && res.status >= 300 && res.status < 400,
			...(bytes ? { bytes } : {})
		};
	}

	// getting a 200 here nearly always means an expired session got swapped for a login page
	async expectRedirect(url: string | URL, options: RequestOptions): Promise<string> {
		const res = await this.request(url, options);
		if (!res.location) {
			throw new SkywardError(
				'protocol',
				`Expected a redirect at step "${options.step}" but got HTTP ${res.status} ` +
					`from ${redactUrl(res.url)}.`,
				{ status: res.status, step: options.step }
			);
		}
		return res.location;
	}

	async follow(url: string | URL, options: RequestOptions): Promise<HttpResponse> {
		let current: string | URL = url;
		let opts = options;

		for (let hop = 0; hop <= this.#maxRedirects; hop++) {
			const res = await this.request(current, opts);
			if (!res.redirected || !res.location) return res;
			current = res.location;
			// RFC 7231: a 303, or a 301/302 after a POST, continues as a GET with no body
			opts = { step: `${options.step}:redirect${hop + 1}`, method: 'GET' };
		}

		throw new SkywardError(
			'protocol',
			`Exceeded ${this.#maxRedirects} redirects at step "${options.step}".`,
			{ step: options.step }
		);
	}
}

function cookieNameOf(setCookie: string): string {
	const eq = setCookie.indexOf('=');
	return eq === -1 ? setCookie : setCookie.slice(0, eq);
}

async function readCappedText(res: Response, step: string): Promise<string> {
	const declared = Number(res.headers.get('content-length') ?? '0');
	if (declared > MAX_BODY_BYTES) {
		throw new SkywardError(
			'protocol',
			`Response at step "${step}" is ${declared} bytes, over the ${MAX_BODY_BYTES} cap.`,
			{ step }
		);
	}
	const text = await res.text();
	if (text.length > MAX_BODY_BYTES) {
		throw new SkywardError('protocol', `Response at step "${step}" exceeded the size cap.`, {
			step
		});
	}
	return text;
}
