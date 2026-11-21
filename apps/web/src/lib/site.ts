export interface AppLocation {
	// origin the app is served from; empty means the same origin as the site
	base: string;
	// true when the app lives at app.<domain>, false when it lives under /app on the site
	subdomain: boolean;
}

export function appLocation(host: string): AppLocation {
	const name = host.toLowerCase().replace(/:\d+$/, '');
	const isSameOrigin =
		!name.includes('.') ||
		name.startsWith('[') ||
		/^[\d.]+$/.test(name) ||
		name.endsWith('.pages.dev') ||
		name.endsWith('.workers.dev');
	if (isSameOrigin) return { base: '', subdomain: false };

	const domain = name.replace(/^(www|app)\./, '');
	return { base: `https://app.${domain}`, subdomain: true };
}

// only /app paths change, everything else comes back as written
export function appHref(host: string, path: string): string {
	const { base, subdomain } = appLocation(host);
	if (!subdomain || !/^\/app(\/|$)/.test(path)) return path;
	const rest = path.replace(/^\/app/, '');
	return base + (rest === '' ? '/' : rest);
}

// a marketing site path as seen from wherever the app is; on app.<domain> that's the bare domain
export function siteHref(host: string, path: string): string {
	const name = host.toLowerCase().replace(/:\d+$/, '');
	return name.startsWith('app.') ? `https://${name.slice(4)}${path}` : path;
}

// the path the app routes on: on app.<domain> the root maps onto /app, the same mapping reroute uses in hooks.ts
export function appPath(url: URL): string {
	if (url.pathname === '/guest') return '/app/guest';
	if (!url.hostname.toLowerCase().startsWith('app.')) return url.pathname;
	if (url.pathname === '/app' || url.pathname.startsWith('/app/')) return url.pathname;
	return url.pathname === '/' ? '/app' : `/app${url.pathname}`;
}
