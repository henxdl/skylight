import { trackFeature } from './analytics';

export type Theme = 'light' | 'dark';

const KEY = 'skylight:theme';
const BAR: Record<Theme, string> = { dark: '#0a0a0c', light: '#e6e6e8' };

export function readTheme(): Theme {
	try {
		return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark';
	} catch {
		return 'dark';
	}
}

export function applyTheme(theme: Theme): void {
	trackFeature('theme');
	const root = document.documentElement;
	if (theme === 'light') root.dataset.theme = 'light';
	else delete root.dataset.theme;
	document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[theme]);
	try {
		if (theme === 'light') localStorage.setItem(KEY, 'light');
		else localStorage.removeItem(KEY);
	} catch {
		// storage may be blocked; the theme stays in memory
	}
}
