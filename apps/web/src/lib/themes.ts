// palette values live in app.css under [data-theme], bar colors repeat in app.html

// group: the first seven lead the picker, the rest follow by scheme
export const THEMES = [
	{
		id: 'dark',
		label: 'Dark',
		scheme: 'dark',
		bar: '#0a0a0c',
		swatch: ['#0a0a0c', '#a9d6ff'],
		group: 'top'
	},
	{
		id: 'oled',
		label: 'OLED',
		scheme: 'dark',
		bar: '#000000',
		swatch: ['#000000', '#d7d7dc'],
		group: 'top'
	},
	{
		id: 'snow',
		label: 'Snow',
		scheme: 'light',
		bar: '#ffffff',
		swatch: ['#ffffff', '#000000'],
		group: 'top'
	},
	{
		id: 'paper',
		label: 'Paper',
		scheme: 'light',
		bar: '#f1ebdd',
		swatch: ['#f1ebdd', '#3b3225'],
		group: 'top'
	},
	{
		id: 'slate',
		label: 'Slate',
		scheme: 'dark',
		bar: '#13161a',
		swatch: ['#13161a', '#c7d3de'],
		group: 'top'
	},
	{
		id: 'mist',
		label: 'Mist',
		scheme: 'light',
		bar: '#e7eaed',
		swatch: ['#e7eaed', '#45586a'],
		group: 'top'
	},
	{
		id: 'cocoa',
		label: 'Cocoa',
		scheme: 'dark',
		bar: '#170f0b',
		swatch: ['#170f0b', '#d9b488'],
		group: 'top'
	},
	{
		id: 'night',
		label: 'Blue night',
		scheme: 'dark',
		bar: '#0b1426',
		swatch: ['#0b1426', '#a8cdff'],
		group: 'dark'
	},
	{
		id: 'forest',
		label: 'Forest',
		scheme: 'dark',
		bar: '#0c1812',
		swatch: ['#0c1812', '#bfe6b6'],
		group: 'dark'
	},
	{
		id: 'teal',
		label: 'Teal',
		scheme: 'dark',
		bar: '#081716',
		swatch: ['#081716', '#6cd6c8'],
		group: 'dark'
	},
	{
		id: 'sunset',
		label: 'Sunset',
		scheme: 'dark',
		bar: '#1a1210',
		swatch: ['#1a1210', '#ff9d6c'],
		group: 'dark'
	},
	{
		id: 'indigo',
		label: 'Indigo',
		scheme: 'dark',
		bar: '#0d0b1d',
		swatch: ['#0d0b1d', '#ab98f5'],
		group: 'dark'
	},
	{
		id: 'plum',
		label: 'Plum',
		scheme: 'dark',
		bar: '#190d1c',
		swatch: ['#190d1c', '#e29fe8'],
		group: 'dark'
	},
	{
		id: 'flamingo',
		label: 'Flamingo',
		scheme: 'dark',
		bar: '#1c0c14',
		swatch: ['#1c0c14', '#ff8fbf'],
		group: 'dark'
	},
	{
		id: 'contrast',
		label: 'High contrast',
		scheme: 'dark',
		bar: '#000000',
		swatch: ['#000000', '#ffffff'],
		group: 'dark'
	},
	{
		id: 'light',
		label: 'Light',
		scheme: 'light',
		bar: '#e4e7ec',
		swatch: ['#e4e7ec', '#2b2b30'],
		group: 'light'
	},
	{
		id: 'sky',
		label: 'Sky',
		scheme: 'light',
		bar: '#dceaf7',
		swatch: ['#dceaf7', '#1f6fc1'],
		group: 'light'
	},
	{
		id: 'lilac',
		label: 'Lilac',
		scheme: 'light',
		bar: '#f0eaf7',
		swatch: ['#f0eaf7', '#6c3fa6'],
		group: 'light'
	},
	{
		id: 'rose',
		label: 'Rose',
		scheme: 'light',
		bar: '#fbeef0',
		swatch: ['#fbeef0', '#b4455f'],
		group: 'light'
	},
	{
		id: 'berry',
		label: 'Berry',
		scheme: 'light',
		bar: '#f7e9ef',
		swatch: ['#f7e9ef', '#9c2d78'],
		group: 'light'
	},
	{
		id: 'peony',
		label: 'Peony',
		scheme: 'light',
		bar: '#fde7f1',
		swatch: ['#fde7f1', '#c72a74'],
		group: 'light'
	}
] as const;

export type Theme = (typeof THEMES)[number]['id'];

export const isTheme = (v: unknown): v is Theme => THEMES.some((t) => t.id === v);

export const themeInfo = (id: Theme) => THEMES.find((t) => t.id === id)!;
