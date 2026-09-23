// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { trackFeature } from './analytics';
import { isTheme, themeInfo, type Theme } from './themes';

const KEY = 'skylight:theme';

export function readTheme(): Theme {
	try {
		const v = localStorage.getItem(KEY);
		return isTheme(v) ? v : 'dark';
	} catch {
		return 'dark';
	}
}

// paints the theme and remembers it on this device, without counting it as a user choice
export function paintTheme(theme: Theme): void {
	const root = document.documentElement;
	if (theme === 'dark') delete root.dataset.theme;
	else root.dataset.theme = theme;
	document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeInfo(theme).bar);
	try {
		if (theme === 'dark') localStorage.removeItem(KEY);
		else localStorage.setItem(KEY, theme);
	} catch {
		// storage may be blocked; the theme stays in memory
	}
}

export function applyTheme(theme: Theme): void {
	trackFeature('theme');
	paintTheme(theme);
}
