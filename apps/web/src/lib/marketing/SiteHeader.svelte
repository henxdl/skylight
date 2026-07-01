<script lang="ts">
	import { page } from '$app/state';
	import Icon from '$lib/components/Icon.svelte';
	import Logo from '$lib/marketing/Logo.svelte';
	import { PRIMARY } from '$lib/marketing/nav';
	import { applyTheme, readTheme, type Theme } from '$lib/theme';

	let stuck = $state(false);
	let theme = $state<Theme>('dark');

	const current = (href: string) => (page.url.pathname === href ? 'page' : undefined);


	// re-reads on nav so a theme change on the settings page also sticks here
	$effect(() => {
		theme = readTheme();
	});

	$effect(() => {
		const onScroll = () => (stuck = window.scrollY > 6);
		onScroll();
		window.addEventListener('scroll', onScroll, { passive: true });
		return () => window.removeEventListener('scroll', onScroll);
	});

	const LABEL: Record<Theme, string> = {
		dark: 'Dark theme. Switch to light.',
		light: 'Light theme. Switch to dark.'
	};

	function cycleTheme() {
		theme = theme === 'dark' ? 'light' : 'dark';
		applyTheme(theme);
	}
</script>

<header class="top" class:stuck>
	<div class="wrap bar">
		<a class="brand" href="/" aria-label="Skylight home">
			<Logo size={30} animate />
			<span>Skylight</span>
		</a>

		<nav class="links" aria-label="Primary">
			{#each PRIMARY as l (l.href)}
				<a href={l.href} aria-current={current(l.href)}>{l.label}</a>
			{/each}
		</nav>

		<div class="right">
			<button class="iconbtn" type="button" onclick={cycleTheme}>
				<Icon name={theme === 'light' ? 'sun' : 'moon'} size={17} />
			</button>

			<a class="btn primary cta-desktop" href="/app/login">Open Skylight</a>

		</div>
	</div>

</header>

