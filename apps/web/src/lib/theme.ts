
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
	document.documentElement.dataset.theme = theme;
	try {
		localStorage.setItem(KEY, theme);
	} catch {}
}
