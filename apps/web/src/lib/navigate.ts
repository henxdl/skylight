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
		location.href = href;
		return;
	}
	await goto(href, opts);
}
