// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
// no cookie, no id, nothing sent if browser says don't track
export type Feature =
	| 'whatif'
	| 'solver'
	| 'theme'
	| 'dopamine-on'
	| 'dopamine-off'
	| 'dopamine-minecraft'
	| 'dopamine-subway'
	| 'dopamine-sand'
	| 'dopamine-gta'
	| 'exam-wi'
	| 'exam-need'
	| 'wi-reset-all'
	| 'added-class';

interface Item {
	type: 'pageview' | 'feature' | 'tour' | 'ctx' | 'funnel' | 'dwell' | 'course' | 'push' | 'popup' | 'phone';
	detail: string;
}

const WAIT_MS = 8000;
const MAX_BATCH = 20;

const K = {
	day: 'skylight:a-day',
	sample: 'skylight:a-sample',
	sampled: 'skylight:a-sampled',
	signup: 'skylight:a-signup'
} as const;

let reported = new Set<Feature>();
const queue: Item[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let listening = false;

function allowed(): boolean {
	if (typeof navigator === 'undefined') return false;
	const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
	return nav.globalPrivacyControl !== true && nav.doNotTrack !== '1';
}

function flag(kind: 'local' | 'session', k: string, v?: string | null): string | null {
	try {
		const st = kind === 'local' ? localStorage : sessionStorage;
		if (v === null) st.removeItem(k);
		else if (v !== undefined) st.setItem(k, v);
		return st.getItem(k);
	} catch {
		/* blocked or full, the count is just skipped */
		return null;
	}
}

let viewing: { route: string; at: number | null } | null = null;

function endView(): void {
	if (viewing?.at != null && viewing.route.startsWith('/app')) send('dwell', `${viewing.route}:${Math.round(Date.now() - viewing.at)}`);
	if (viewing) viewing.at = null;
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
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'visible') {
				if (viewing) viewing.at = Date.now();
				return;
			}
			endView();
			flush();
		});
		addEventListener('pagehide', () => {
			endView();
			flush();
		});
	}
	queue.push({ type, detail });
	if (queue.length >= MAX_BATCH) flush();
	else timer ??= setTimeout(flush, WAIT_MS);
}

export function trackPageview(routeId: string | null | undefined): void {
	reported = new Set();
	endView();
	viewing = routeId ? { route: routeId, at: Date.now() } : null;
	if (routeId) send('pageview', routeId);
	// dynamic, state.svelte imports this module
	if (routeId?.startsWith('/app')) void import('./usage.svelte').then((m) => m.watchUsage()).catch(() => {});
}

export function trackFeature(feature: Feature): void {
	if (reported.has(feature)) return;
	reported.add(feature);
	send('feature', feature);
}

// aggregate only: every tour event is just a counter bump server side, nothing ties steps to a person
export type TourExit = 'next' | 'back' | 'skip' | 'hide';

export function trackTour(
	what: 'start' | 'replay' | { done: number } | { skip: number } | { step: number; ms: number; exit: TourExit }
): void {
	if (typeof what === 'string') send('tour', what);
	else if ('done' in what) send('tour', `done:${Math.round(what.done)}`);
	else if ('skip' in what) send('tour', `skip:${what.skip}`);
	else {
		send('tour', `step:${what.step}:${Math.round(what.ms)}:${what.exit}`);
		// pagehide already ran the batch flush by now, so an abandoned step has to push itself out
		if (what.exit === 'hide') flush();
	}
}

export function trackActive(mode: 'account' | 'sample'): void {
	const day = new Date().toLocaleDateString('en-CA');
	if (!allowed() || flag('local', K.day) === day) return;
	flag('local', K.day, day);
	const nav = navigator as Navigator & { standalone?: boolean };
	const pwa = matchMedia('(display-mode: standalone)').matches || nav.standalone === true;
	send('ctx', `${pwa ? 'pwa' : 'tab'}:${mode}`);
}

export function trackSample(): void {
	if (flag('session', K.sampled)) return;
	flag('session', K.sampled, '1');
	flag('local', K.sample, '1');
	send('funnel', 'sample');
}

export const trackSignupSubmit = (): void => send('funnel', 'signup-submit');

export const trackPhone = (step: 'prompt-shown' | 'qr-shown' | 'installed' | 'push-on'): void => send('phone', step);

export function trackSignupOk(): void {
	send('funnel', flag('local', K.sample) ? 'signup-ok-sample' : 'signup-ok');
	flag('local', K.sample, null);
	flag('session', K.signup, String(Date.now()));
}

export function trackGradesShown(): void {
	const at = Number(flag('session', K.signup));
	if (!at) return;
	flag('session', K.signup, null);
	send('funnel', `first-grades:${Math.max(0, Date.now() - at)}`);
}

let loginFails = 0;

export function trackLoginFail(): void {
	loginFails++;
}

export function trackLoginOk(): void {
	send('funnel', loginFails ? 'login-ok-retry' : 'login-ok');
	loginFails = 0;
}

export function trackLoginLeave(): void {
	if (!loginFails) return;
	loginFails = 0;
	send('funnel', 'login-gave-up');
	flush();
}

export const trackCourse = (alertPeriod?: string): void => send('course', alertPeriod ? `alert:${alertPeriod}` : 'plain');

export const trackPushPermission = (perm: NotificationPermission): void => send('push', `perm:${perm}`);

export type Popup = 'whatsnew' | 'notify' | 'install' | 'dopamine' | 'feedback';
const decided = new Set<Popup>();

// first outcome per page load wins, so a button that acts and then closes counts once
export function trackPopup(name: Popup, outcome: 'act' | 'dismiss' | 'never'): void {
	if (decided.has(name)) return;
	decided.add(name);
	send('popup', `${name}:${outcome}`);
}
