// Copyright (c) 2024 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import type { Cookie } from './http/cookie-jar.js';

// sealed into an encrypted cookie, so it has to survive JSON.stringify; holds session cookies, never credentials
export interface SkywardSession {
	districtId: string;
	cookies: Cookie[];
	establishedAt: number;
	studentKey?: string;
}

// skyward's idle timeout is ~20min, expiring a bit early trades one silent re-login for fewer failures
export const SESSION_SOFT_TTL_MS = 15 * 60 * 1000;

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
	| { from: 'skyward'; session: SkywardSession; credentials?: SkywardCredentials };
