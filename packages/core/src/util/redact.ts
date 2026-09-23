// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// central redaction, everything that might hit a log or fixture goes through here first
const SECRET_NAMES = [
	'SAMLResponse',
	'SAMLRequest',
	'MSISAuthenticated',
	'MSISAuth',
	'MSISSamlRequest',
	'MSISLoopDetectionCookie',
	'clsession',
	'connect.sid',
	'_csrf',
	'LoginHistoryIdentifier',
	'PreventSameSiteRedirect',
	'lpssotoken',
	'RelayState',
	'token',
	'code',
	'Password',
	'UserName',
	'login',
	'password',
	'username'
] as const;

const SECRET_NAME_SET: ReadonlySet<string> = new Set<string>(
	SECRET_NAMES.map((n) => n.toLowerCase())
);

// matches any SessionIDXxxSky-style cookie name, not just this district's
const SESSION_COOKIE_NAME = String.raw`SessionID[A-Za-z0-9]*`;

function escapeForRegex(s: string): string {
	return s.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
}

// longer names come first in SECRET_NAMES so MSISAuth doesn't shadow MSISAuthenticated
const KV_SOURCE =
	String.raw`\b(` +
	[...SECRET_NAMES.map(escapeForRegex), SESSION_COOKIE_NAME].join('|') +
	String.raw`)\s*=\s*([^;&\s"'<]+)`;

const LONG_B64_SOURCE = String.raw`\b[A-Za-z0-9+/_-]{60,}={0,2}`;

// deliberately greedy: a lazy match would stop at the inner </Assertion> and leave the outer envelope exposed
const SAML_XML_SOURCE = String.raw`<(?:samlp?:)?(?:Response|Assertion)\b[\s\S]*<\/(?:samlp?:)?(?:Response|Assertion)>`;

const EMAIL_SOURCE = String.raw`\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b`;

export function redact(input: string): string {
	if (!input) return input;
	return input
		.replace(new RegExp(SAML_XML_SOURCE, 'gi'), '<SAML:redacted>')
		.replace(new RegExp(KV_SOURCE, 'gi'), (_m, key: string) => `${key}=<redacted>`)
		.replace(new RegExp(LONG_B64_SOURCE, 'g'), '<redacted:b64>')
		.replace(new RegExp(EMAIL_SOURCE, 'g'), '<redacted:email>');
}

export function isSecretName(name: string): boolean {
	const lower = name.trim().toLowerCase();
	return SECRET_NAME_SET.has(lower) || lower.startsWith('sessionid');
}

export function redactCookieHeader(value: string): string {
	return value
		.split(/;\s*/)
		.map((part) => {
			const eq = part.indexOf('=');
			if (eq === -1) return part;
			const name = part.slice(0, eq);
			return isSecretName(name) ? `${name}=<redacted>` : part;
		})
		.join('; ');
}

export function redactUrl(url: string | URL): string {
	let parsed: URL;
	try {
		parsed = typeof url === 'string' ? new URL(url) : url;
	} catch {
		return redact(String(url));
	}
	const keys = [...parsed.searchParams.keys()];
	const query = keys.length ? `?${keys.map((k) => `${k}=<redacted>`).join('&')}` : '';
	return `${parsed.origin}${parsed.pathname}${query}`;
}

export function redactDeep<T>(value: T): T {
	if (typeof value === 'string') return redact(value) as T;
	if (Array.isArray(value)) return value.map(redactDeep) as unknown as T;
	if (value && typeof value === 'object') {
		const out: Record<string, unknown> = {};
		for (const [k, v] of Object.entries(value)) {
			out[k] = isSecretName(k) ? '<redacted>' : redactDeep(v);
		}
		return out as T;
	}
	return value;
}
