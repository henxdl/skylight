// custom cursor preference, device-local and off by default, read without the app state so marketing and login pages honour it too
const KEY = 'skylight:cursor';

function read(): boolean {
	try {
		return localStorage.getItem(KEY) === '1';
	} catch {
		return false;
	}
}

// shared by the root layout and the settings page, so a toggle mounts or removes the cursor right away
export const cursorPref = $state({ on: false });

// browser only, called from the layout's onMount so ssr and prerender never touch storage
export function loadCursorPref(): void {
	cursorPref.on = read();
}

export function setCursorPref(v: boolean): void {
	cursorPref.on = v;
	try {
		if (v) localStorage.setItem(KEY, '1');
		else localStorage.removeItem(KEY);
	} catch {
		// storage may be blocked; the choice stays in memory for this page load
	}
}
