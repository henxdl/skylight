// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { goto } from '$app/navigation';
import { appHref } from './site';

// goto() throws on a different origin, and appHref() returns one once the app has its own subdomain,
// so callers that might cross it go through here. kept out of site.ts so that stays $app-free and testable
export async function gotoApp(
	host: string,
	path: string,
	opts?: Parameters<typeof goto>[1]
): Promise<void> {
	const href = appHref(host, path);
	if (/^https?:\/\//.test(href)) {
		const u = new URL(href);
		// same origin as where we already are (eg. already on app.<domain>) - stay client-side
		if (u.origin !== location.origin) {
			location.href = href;
			return;
		}
		await goto(u.pathname + u.search + u.hash, opts);
		return;
	}
	await goto(href, opts);
}
