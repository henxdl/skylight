// no cookie, no id, nothing sent if browser says don't track
export type Feature = 'whatif' | 'solver' | 'theme';

interface Item {
	type: 'pageview' | 'feature';
	detail: string;
}


let reported = new Set<Feature>();

function allowed(): boolean {
	if (typeof navigator === 'undefined') return false;
	const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
	return nav.globalPrivacyControl !== true && nav.doNotTrack !== '1';
}


function send(type: Item['type'], detail: string): void {
	if (!allowed()) return;
	try {
		void fetch('/app/api/event', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ events: [{ type, detail }] })
		}).catch(() => {});
	} catch {
		/* counting must never get in the way */
	}
}

export function trackPageview(routeId: string | null | undefined): void {
	reported = new Set();
	if (routeId) send('pageview', routeId);
}

export function trackFeature(feature: Feature): void {
	if (reported.has(feature)) return;
	reported.add(feature);
	send('feature', feature);
}
