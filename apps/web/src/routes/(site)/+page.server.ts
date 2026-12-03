// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { RETURNING_COOKIE, typedVisit } from '$lib/returning';
import { appHref } from '$lib/site';
import type { PageServerLoad } from './$types';

const RECENT_COOKIE = 'skylight_site';
const RECENT_S = 600;

// a visit within RECENT_S of the last one (the back button included) stays, and ?site always does
export const load: PageServerLoad = ({ cookies, request, url, setHeaders }) => {
	setHeaders({ vary: 'Cookie, Sec-Fetch-Site', 'cache-control': 'private, no-cache' });
	const recent = cookies.get(RECENT_COOKIE) === '1';
	cookies.set(RECENT_COOKIE, '1', { path: '/', maxAge: RECENT_S, httpOnly: true, sameSite: 'lax' });
	const go =
		!recent &&
		!url.searchParams.has('site') &&
		cookies.get(RETURNING_COOKIE) === '1' &&
		typedVisit(request.headers);
	return { go: go ? `${appHref(url.host, '/app')}?from=site` : null };
};
