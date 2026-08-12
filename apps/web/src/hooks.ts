import type { Reroute } from '@sveltejs/kit';
import { appPath } from '$lib/site';

// on app.<domain> the app is the subdomain root, so route those paths onto /app
export const reroute: Reroute = ({ url }) => {
	const path = appPath(url);
	if (path !== url.pathname) return path;
};
