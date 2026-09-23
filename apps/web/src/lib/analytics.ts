// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// no cookie, no id, nothing sent if browser says don't track
export type Feature = 'whatif' | 'solver' | 'theme';

interface Item {
	type: 'pageview' | 'feature';
	detail: string;
}

const WAIT_MS = 8000;
const MAX_BATCH = 20;

let reported = new Set<Feature>();
const queue: Item[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let listening = false;

function allowed(): boolean {
	if (typeof navigator === 'undefined') return false;
	const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
	return nav.globalPrivacyControl !== true && nav.doNotTrack !== '1';
}

function flush(): void {
	clearTimeout(timer);
	timer = undefined;
	if (queue.length === 0) return;
	const batch = queue.splice(0, MAX_BATCH);
	try {
		void fetch('/app/api/event', {
			method: 'POST',
			keepalive: true,
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ events: batch })
		}).catch(() => {});
	} catch {
		/* counting must never get in the way */
	}
	if (queue.length > 0) flush();
}

function send(type: Item['type'], detail: string): void {
	if (!allowed()) return;
	if (!listening && typeof document !== 'undefined') {
		listening = true;
		document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
		addEventListener('pagehide', flush);
	}
	queue.push({ type, detail });
	if (queue.length >= MAX_BATCH) flush();
	else timer ??= setTimeout(flush, WAIT_MS);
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
