// palette values live in app.css under [data-theme], bar colors repeat in app.html

export const THEMES = [
	{ id: 'dark', label: 'Dark', scheme: 'dark', bar: '#0a0a0c', swatch: ['#0a0a0c', '#ececee'] },
	{ id: 'light', label: 'Light', scheme: 'light', bar: '#e6e6e8', swatch: ['#e6e6e8', '#2b2b30'] },
	{
		id: 'contrast',
		label: 'High contrast',
		scheme: 'dark',
		bar: '#000000',
		swatch: ['#000000', '#ffffff']
	},
	{ id: 'paper', label: 'Paper', scheme: 'light', bar: '#f1ebdd', swatch: ['#f1ebdd', '#3b3225'] },
	{
		id: 'night',
		label: 'Blue night',
		scheme: 'dark',
		bar: '#0b1426',
		swatch: ['#0b1426', '#a8cdff']
	},
	{ id: 'forest', label: 'Forest', scheme: 'dark', bar: '#0c1812', swatch: ['#0c1812', '#bfe6b6'] }
] as const;

export type Theme = (typeof THEMES)[number]['id'];

export const isTheme = (v: unknown): v is Theme => THEMES.some((t) => t.id === v);

export const themeInfo = (id: Theme) => THEMES.find((t) => t.id === id)!;
