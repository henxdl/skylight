// Copyright (c) 2024 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import type { Cookie } from './http/cookie-jar.js';
import { SkywardError } from './errors.js';

// sealed into an encrypted cookie, so it has to survive JSON.stringify; holds session cookies, never credentials
export interface SkywardSession {
	districtId: string;
	cookies: Cookie[];
	establishedAt: number;
	studentKey?: string;
}

// skyward's idle timeout is ~20min, expiring a bit early trades one silent re-login for fewer failures
export const SESSION_SOFT_TTL_MS = 15 * 60 * 1000;

// nothing captured says how long a clsession lives, so a saved one is only trusted for an hour after it was
// last used; past that the password costs the same as a dead clsession plus the couple of requests it wastes
export const CLASSLINK_TTL_MS = 60 * 60 * 1000;

export function isStale(session: SkywardSession, now = Date.now()): boolean {
	return now - session.establishedAt > SESSION_SOFT_TTL_MS;
}

export interface SkywardCredentials {
	username: string;
	password: string;
}

// where to resume the auth chain from, skips the front half when we already hold a live session
export type AuthStart =
	| { from: 'credentials'; credentials: SkywardCredentials }
	| { from: 'classlink'; cookies: Cookie[]; credentials?: SkywardCredentials }
	| { from: 'skyward'; session: SkywardSession; classlink?: Cookie[]; credentials?: SkywardCredentials };

// a student signing into skyward themselves ends our session, which shows up mid-sync as a 401 or a bounced screen
export function isSessionLost(e: unknown): boolean {
	return e instanceof SkywardError && (e.kind === 'expired' || e.status === 401);
}
