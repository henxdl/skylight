// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
export type MotionPref = 'full' | 'reduce' | 'system';

// full by default, battery saver and school laptops report reduce and froze the app
const KEY = 'skylight:motion';
const OS_REDUCE = '(prefers-reduced-motion: reduce)';

export const MOTION_PREFS: ReadonlyArray<{ value: MotionPref; label: string }> = [
	{ value: 'full', label: 'Full' },
	{ value: 'reduce', label: 'Reduced' },
	{ value: 'system', label: 'Match device' }
];

let pref: MotionPref | null = null;
let watching = false;

function readPref(): MotionPref {
	try {
		const v = localStorage.getItem(KEY);
		return v === 'reduce' || v === 'system' ? v : 'full';
	} catch {
		return 'full';
	}
}

export const motionPref = (): MotionPref =>
	typeof document === 'undefined' ? 'full' : (pref ??= readPref());

// marketing visitors can't reach the setting, so the site follows the device
const onSite = (): boolean =>
	typeof location !== 'undefined' && !location.hostname.toLowerCase().startsWith('app.') && !/^\/app(\/|$)/.test(location.pathname);

export const reducedMotion = (): boolean => {
	const p = motionPref();
	if (p === 'reduce') return true;
	return (p === 'system' || onSite()) && typeof matchMedia !== 'undefined' && matchMedia(OS_REDUCE).matches;
};

export const ms = (n: number): number => (reducedMotion() ? 0 : n);

// app.html sets the attribute before first paint, this keeps it in step after a change
export function applyMotion(): void {
	if (typeof document === 'undefined') return;
	const r = document.documentElement;
	if (reducedMotion()) r.dataset.motion = 'reduce';
	else delete r.dataset.motion;
	if (watching || typeof matchMedia === 'undefined') return;
	watching = true;
	matchMedia(OS_REDUCE).addEventListener('change', applyMotion);
}

export function setMotionPref(p: MotionPref): void {
	pref = p;
	try {
		if (p === 'full') localStorage.removeItem(KEY);
		else localStorage.setItem(KEY, p);
	} catch {
		/* blocked; the choice still holds for this page load */
	}
	applyMotion();
}
