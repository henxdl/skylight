import type { Handle, HandleServerError } from '@sveltejs/kit';
import { getServices } from '$lib/server/container';

export const handle: Handle = async ({ event, resolve }) => {
	const isApi = event.url.pathname.startsWith('/app/api/');

	if (isApi) {
		event.locals.services = await getServices();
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
