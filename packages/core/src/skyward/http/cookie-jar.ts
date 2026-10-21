// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { redactCookieHeader } from '../../util/redact.js';

// domain/path-scoped cookie jar with real RFC 6265 scoping, since workers' fetch has no jar of its own

export interface Cookie {
	name: string;
	value: string;
	domain: string;
	path: string;
	hostOnly: boolean;
	secure: boolean;
	expires?: Date;
}

const SEP = String.fromCharCode(0);

export class CookieJar {
	readonly #cookies = new Map<string, Cookie>();

	storeFromResponse(res: Response, reqUrl: string | URL): void {
		// getSetCookie() is required here: headers.get('set-cookie') folds multiple cookies into
		// one comma-joined string, which breaks once an Expires date is in there
		for (const header of res.headers.getSetCookie()) {
			this.storeFromHeader(header, reqUrl);
		}
	}

	storeFromHeader(setCookie: string, reqUrl: string | URL): void {
		const cookie = parseSetCookie(setCookie, new URL(reqUrl));
		if (!cookie) return;
		if (cookie.expires && cookie.expires.getTime() <= Date.now()) {
			this.#cookies.delete(keyOf(cookie));
			return;
		}
		this.#cookies.set(keyOf(cookie), cookie);
	}

	set(name: string, value: string, url: string | URL): void {
		const parsed = new URL(url);
		const cookie: Cookie = {
			name,
			value,
			domain: parsed.hostname.toLowerCase(),
			path: '/',
			hostOnly: true,
			secure: parsed.protocol === 'https:'
		};
		this.#cookies.set(keyOf(cookie), cookie);
	}

	get(name: string): string | undefined {
		for (const cookie of this.#cookies.values()) {
			if (cookie.name === name) return cookie.value;
		}
		return undefined;
	}

	headerFor(url: string | URL): string | undefined {
		const u = new URL(url);
		const now = Date.now();
		const matches = [...this.#cookies.values()]
			.filter((c) => {
				if (c.expires && c.expires.getTime() <= now) return false;
				if (c.secure && u.protocol !== 'https:') return false;
				if (!domainMatches(u.hostname, c)) return false;
				return pathMatches(u.pathname, c.path);
			})
			.sort((a, b) => b.path.length - a.path.length);

		if (matches.length === 0) return undefined;
		return matches.map((c) => `${c.name}=${c.value}`).join('; ');
	}

	dropHost(host: string): void {
		for (const [k, c] of this.#cookies) if (domainMatches(host, c)) this.#cookies.delete(k);
	}

	toJSON(): Cookie[] {
		return [...this.#cookies.values()];
	}

	// unlike set(), keeps a cookie's original domain scoping instead of rebuilding it host-only
	loadFrom(cookies: readonly Cookie[]): this {
		for (const c of cookies) {
			this.#cookies.set(keyOf(c), {
				...c,
				...(c.expires ? { expires: new Date(c.expires) } : {})
			});
		}
		return this;
	}

	static fromJSON(cookies: readonly Cookie[]): CookieJar {
		return new CookieJar().loadFrom(cookies);
	}

	describe(): string {
		return redactCookieHeader([...this.#cookies.values()].map((c) => `${c.name}=x`).join('; '));
	}

	get size(): number {
		return this.#cookies.size;
	}
}

function keyOf(c: Cookie): string {
	return `${c.domain}${SEP}${c.path}${SEP}${c.name}`;
}

function parseSetCookie(header: string, reqUrl: URL): Cookie | null {
	const parts = header.split(';');
	const first = parts[0];
	if (!first) return null;

	const eq = first.indexOf('=');
	if (eq <= 0) return null;

	const name = first.slice(0, eq).trim();
	const value = first.slice(eq + 1).trim();
	if (!name) return null;

	let domain: string | undefined;
	let path: string | undefined;
	let secure = false;
	let expires: Date | undefined;
	let maxAge: number | undefined;

	for (const attr of parts.slice(1)) {
		const idx = attr.indexOf('=');
		const key = (idx === -1 ? attr : attr.slice(0, idx)).trim().toLowerCase();
		const val = idx === -1 ? '' : attr.slice(idx + 1).trim();

		switch (key) {
			case 'domain':
				// leading dot is legacy syntax, RFC 6265 says ignore it
				domain = val.replace(/^\./, '').toLowerCase();
				break;
			case 'path':
				if (val.startsWith('/')) path = val;
				break;
			case 'secure':
				secure = true;
				break;
			case 'expires': {
				const d = new Date(val);
				if (!Number.isNaN(d.getTime())) expires = d;
				break;
			}
			case 'max-age': {
				const n = Number(val);
				if (Number.isFinite(n)) maxAge = n;
				break;
			}
		}
	}

	if (maxAge !== undefined) expires = new Date(Date.now() + maxAge * 1000);

	const hostOnly = domain === undefined || domain === '';
	const effectiveDomain = hostOnly ? reqUrl.hostname.toLowerCase() : domain!;

	if (!hostOnly && !isSubdomainOf(reqUrl.hostname.toLowerCase(), effectiveDomain)) {
		return null;
	}

	return {
		name,
		value,
		domain: effectiveDomain,
		path: path ?? defaultPath(reqUrl.pathname),
		hostOnly,
		secure,
		...(expires ? { expires } : {})
	};
}

// RFC 6265 5.1.4 default-path
function defaultPath(pathname: string): string {
	if (!pathname.startsWith('/')) return '/';
	const lastSlash = pathname.lastIndexOf('/');
	return lastSlash <= 0 ? '/' : pathname.slice(0, lastSlash);
}

function domainMatches(host: string, cookie: Cookie): boolean {
	const h = host.toLowerCase();
	return cookie.hostOnly ? h === cookie.domain : isSubdomainOf(h, cookie.domain);
}

function isSubdomainOf(host: string, domain: string): boolean {
	return host === domain || host.endsWith(`.${domain}`);
}

// RFC 6265 5.1.4 path-match
function pathMatches(requestPath: string, cookiePath: string): boolean {
	if (requestPath === cookiePath) return true;
	if (!requestPath.startsWith(cookiePath)) return false;
	return cookiePath.endsWith('/') || requestPath[cookiePath.length] === '/';
}
