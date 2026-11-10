import type { RequestEvent } from '@sveltejs/kit';
import { HttpFail, str } from './api';

// guests have no session, a signed token from their last sync stands in for one on feedback routes
export const guestToken = (
	event: RequestEvent,
	username: string,
	password?: string
): Promise<string | null> => event.locals.services.feedback.guestToken(username, password);

export const verifyGuestToken = (event: RequestEvent, token: unknown): Promise<string | null> =>
	event.locals.services.feedback.guestName(str(token, 512));

// same wording wherever a guest's token is missing, expired or forged
export async function requireGuest(event: RequestEvent, token: unknown): Promise<string> {
	const name = await verifyGuestToken(event, token);
	if (!name) throw new HttpFail(401, 'Sign in as a guest again to send feedback or see replies.');
	return name;
}

// limiter keys are stored, so the guest's skyward username goes in hashed
export const guestKey = (event: RequestEvent, name: string): Promise<string> =>
	event.locals.services.accounts.studentKey(name);
