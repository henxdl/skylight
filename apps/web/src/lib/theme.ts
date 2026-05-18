
export type Theme = 'light' | 'dark';

const KEY = 'skylight:theme';
const BAR: Record<Theme, string> = { dark: '#0a0a0c', light: '#e6e6e8' };

export function readTheme(): Theme {
	try {
		return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light';
	} catch {
		return 'light';
	}
}

export function applyTheme(theme: Theme): void {
	const root = document.documentElement;
	root.dataset.theme = theme;
	document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[theme]);
	try {
		localStorage.setItem(KEY, theme);
	} catch {}
}
