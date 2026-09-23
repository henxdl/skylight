// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import type { Handle, HandleServerError } from '@sveltejs/kit';
import { dev } from '$app/environment';
import { getServices } from '$lib/server/container';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

export const handle: Handle = async ({ event, resolve }) => {
	const isApi = event.url.pathname.startsWith('/app/api/');

	if (isApi) {
		// cron is called by a scheduler not a browser, it authenticates with its own secret
		const exempt = event.url.pathname === '/app/api/cron';
		if (!exempt && !SAFE.has(event.request.method) && event.request.headers.get('origin') !== event.url.origin) {
			return new Response(JSON.stringify({ error: 'Cross-origin request refused.' }), {
				status: 403,
				headers: { 'content-type': 'application/json' }
			});
		}

		event.locals.services = await getServices(event.platform);
		const cookie = event.cookies.get(event.locals.services.sessionCookie.name);
		event.locals.session = await event.locals.services.accounts.resolve(cookie);
	}

	const response = await resolve(event);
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
