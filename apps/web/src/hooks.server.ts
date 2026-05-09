import type { Handle, HandleServerError } from '@sveltejs/kit';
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
	if (isApi) response.headers.set('cache-control', 'no-store');
	return response;
};

export const handleError: HandleServerError = ({ error, event }) => {
	console.error('unhandled', event.url.pathname, error);
	return { message: 'Internal error.' };
};
