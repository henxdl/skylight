import { json, type RequestEvent } from '@sveltejs/kit';
import type { RateLimiter } from '@skylight/ports';

// handlers throw HttpFail/AuthError, api() turns them into { error } json
export class HttpFail extends Error {
	constructor(
		readonly status: number,
		message: string,
		readonly headers: Record<string, string> = {}
	) {
		super(message);
	}
}


type Handler = (event: RequestEvent) => Promise<Response>;

export const api =
	(handler: Handler): Handler =>
	async (event) => {
		try {
			return await handler(event);
		} catch (e) {
			if (e instanceof HttpFail) return json({ error: e.message }, { status: e.status, headers: e.headers });
			// never echo internal messages, they can carry request/response text
			console.error('api error', event.url.pathname, e);
			return json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
		}
	};


export function clientIp(event: RequestEvent): string {
	try {
		return event.getClientAddress();
	} catch {
		return 'unknown';
	}
}

export async function enforce(
	event: RequestEvent,
	key: string,
	limit: number,
	windowSeconds: number,
	limiter: RateLimiter = event.locals.services.limiter
): Promise<void> {
	const r = await limiter.hit(key, limit, windowSeconds);
	if (!r.allowed) {
		throw new HttpFail(429, 'Too many attempts. Please wait a bit and try again.', {
			'retry-after': String(r.retryAfterSeconds)
		});
	}
}


export async function readJson<T extends Record<string, unknown>>(event: RequestEvent): Promise<Partial<T>> {
	try {
		const body = await event.request.json();
		if (body && typeof body === 'object' && !Array.isArray(body)) return body as Partial<T>;
	} catch {}
	throw new HttpFail(400, 'Expected a JSON body.');
}

export const str = (v: unknown, max = 256): string => (typeof v === 'string' && v.length <= max ? v : '');

export function setSessionCookie(event: RequestEvent, value: string, maxAge: number): void {
	event.cookies.set('skylight_session', value, { path: '/', httpOnly: true, secure: true, sameSite: 'lax', maxAge });
}

export function clearSessionCookie(event: RequestEvent): void {
	event.cookies.delete('skylight_session', { path: '/', httpOnly: true, secure: true, sameSite: 'lax' });
}

