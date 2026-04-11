import type { Handle, HandleServerError } from '@sveltejs/kit';

export const handle: Handle = async ({ event, resolve }) => {
	const response = await resolve(event);
	response.headers.set('x-content-type-options', 'nosniff');
	return response;
};

export const handleError: HandleServerError = ({ error, event }) => {
	console.error('unhandled', event.url.pathname, error);
	return { message: 'Internal error.' };
};
