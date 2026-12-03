// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { appLocation } from './site';

// no identity in it, just "this browser has opened the app", so a typed visit to the site can skip it
export const RETURNING_COOKIE = 'skylight_app';
const MAX_AGE_S = 400 * 86_400;

export function markReturning(host: string): void {
	const { base, subdomain } = appLocation(host);
	const domain = subdomain ? `; Domain=${new URL(base).hostname.replace(/^app\./, '')}` : '';
	const secure = location.protocol === 'https:' ? '; Secure' : '';
	try {
		document.cookie = `${RETURNING_COOKIE}=1; Path=/; Max-Age=${MAX_AGE_S}; SameSite=Lax${domain}${secure}`;
	} catch {
		/* cookies blocked; the site just shows its landing page */
	}
}

// typed, autocompleted or bookmarked: a link from search or another page always carries a fetch site
export const typedVisit = (h: Headers): boolean =>
	h.get('sec-fetch-site') === 'none' && h.get('sec-fetch-mode') === 'navigate';
