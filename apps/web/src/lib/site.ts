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
