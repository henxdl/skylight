// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import type { Handle, HandleServerError } from '@sveltejs/kit';
import { dev } from '$app/environment';
import { outageResponse, setSessionCookie } from '$lib/server/api';
import { getServices } from '$lib/server/container';
import { classifyOutage } from '$lib/server/health';
import { appHref } from '$lib/site';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);
// the session cookie is host-only, it wouldn't follow to app.<domain>
const SIGN_IN = /^\/app\/(login|signup|reset|guest)\/?$/;

export const handle: Handle = async ({ event, resolve }) => {
	if (SAFE.has(event.request.method) && SIGN_IN.test(event.url.pathname)) {
		const href = appHref(event.url.hostname, event.url.pathname);
		if (href.startsWith('https://') && new URL(href).hostname !== event.url.hostname) {
			return new Response(null, { status: 307, headers: { location: href + event.url.search } });
		}
	}

	const isApi = event.url.pathname.startsWith('/app/api/');
	let down: Response | null = null;

	if (isApi && event.url.pathname !== '/app/api/status') {
		// cron is called by a scheduler not a browser, it authenticates with its own secret
		const exempt = event.url.pathname === '/app/api/cron';
		if (!exempt && !SAFE.has(event.request.method) && event.request.headers.get('origin') !== event.url.origin) {
			return new Response(JSON.stringify({ error: 'Cross-origin request refused.' }), {
				status: 403,
				headers: { 'content-type': 'application/json' }
			});
		}

		try {
			event.locals.services = await getServices(event.platform);
			const cookie = event.cookies.get(event.locals.services.sessionCookie.name);
			const session = await event.locals.services.accounts.resolve(cookie);
			event.locals.session = session;
			// sliding expiry; a handler that signs in, out or rotates the cookie sets it again later and wins
			const renewed = session && (await event.locals.services.accounts.renew(session).catch(() => null));
			if (renewed) setSessionCookie(event, renewed.cookie, renewed.maxAge);
		} catch (e) {
			down = outageResponse(event, classifyOutage(e, Date.now()));
		}
	}

	// ssr is off under /app, so its noindex meta and title never reach a crawler without js
	const appPage = !isApi && (event.url.pathname.startsWith('/app') || event.url.hostname.startsWith('app.'));
	const response =
		down ??
		(await resolve(
			event,
			appPage ? { transformPageChunk: ({ html }) => (html.includes('</head>') && !/<title[\s>]/.test(html) ? html.replace('</head>', '<title>Skylight</title></head>') : html) } : undefined
		));
	if (appPage) response.headers.set('x-robots-tag', 'noindex, nofollow');
	response.headers.set('x-content-type-options', 'nosniff');
	response.headers.set('referrer-policy', 'no-referrer');
	response.headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=()');
	response.headers.set('cross-origin-opener-policy', 'same-origin');
	// HSTS on localhost would make the browser refuse plain http there afterward
	if (!dev) response.headers.set('strict-transport-security', 'max-age=31536000; includeSubDomains');
	if (isApi) response.headers.set('cache-control', 'no-store');
	return response;
};

export const handleError: HandleServerError = ({ error, event }) => {
	const kind = error instanceof Error ? error.name : typeof error;
	console.error('unhandled', event.url.pathname, kind);
	return { message: 'Internal error.' };
};
