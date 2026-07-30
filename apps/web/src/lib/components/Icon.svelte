<script lang="ts">
	type Name = 'home' | 'list' | 'gpa' | 'settings' | 'refresh' | 'sun' | 'moon' | 'reset' | 'x' | 'plus' | 'bell' | 'calendar' | 'check' | 'eye' | 'eyeoff' | 'arrow' | 'spark' | 'info';
	let { name, size = 20 }: { name: Name; size?: number } = $props();
	const paths: Record<Name, string> = {
		home: 'M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10',
		list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
		gpa: 'M4 19V9m6 10V5m6 14v-7m4 7H2',
		settings: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm7.4-2.5.1-1-.1-1 1.9-1.5-1.8-3.1-2.3.9a7 7 0 0 0-1.7-1L15 4.5h-3.6l-.4 2.8a7 7 0 0 0-1.7 1l-2.3-.9-1.8 3.1L7.1 12l-.1 1 .1 1-1.9 1.5 1.8 3.1 2.3-.9a7 7 0 0 0 1.7 1l.4 2.8H15l.4-2.8a7 7 0 0 0 1.7-1l2.3.9 1.8-3.1-1.8-1.5Z',
		refresh: 'M20 12a8 8 0 1 1-2.5-5.8M20 4v5h-5',
		sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0-13v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M5.6 18.4 7 17m10-10 1.4-1.4',
		moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z',
		reset: 'M4 12a8 8 0 1 0 2.5-5.8M4 4v5h5',
		x: 'M6 6l12 12M18 6 6 18',
		plus: 'M12 5v14M5 12h14',
		bell: 'M6 9a6 6 0 1 1 12 0c0 6 2 7 2 7H4s2-1 2-7Zm4 10a2 2 0 0 0 4 0',
		calendar: 'M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Zm-1 5h16M8 3v4m8-4v4',
		check: 'M20 6 9 17l-5-5',
		eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
		eyeoff: 'M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.2 3.9M6.7 6.8A17 17 0 0 0 2 12s3.5 6 10 6c1.5 0 2.8-.3 4-.8M9.9 9.9a3 3 0 0 0 4.2 4.2',
		arrow: 'M5 12h14m-6-6 6 6-6 6',
		spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8ZM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9Z',
		info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-8v5m0-9h.01'
	};
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
	<path d={paths[name]} />
</svg>
