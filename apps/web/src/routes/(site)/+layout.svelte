<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import '$lib/marketing/marketing.css';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { fly } from 'svelte/transition';
	import { trackPageview } from '$lib/analytics';
	import SiteFooter from '$lib/marketing/SiteFooter.svelte';
	import SiteHeader from '$lib/marketing/SiteHeader.svelte';
	import { ms } from '$lib/motion';
	import { readTheme } from '$lib/theme';
	import { themeInfo } from '$lib/themes';

	let { children } = $props();

	afterNavigate(({ to }) => trackPageview(to?.route.id));

	// the site is dark only; the app's theme stays stored and comes back on the way into /app
	$effect(() => {
		const root = document.documentElement;
		const bar = document.querySelector('meta[name="theme-color"]');
		delete root.dataset.theme;
		bar?.setAttribute('content', themeInfo('dark').bar);
		return () => {
			const t = readTheme();
			if (t !== 'dark') root.dataset.theme = t;
			bar?.setAttribute('content', themeInfo(t).bar);
		};
	});
</script>

<div class="site">
	<a class="skip" href="#main">Skip to content</a>
	<SiteHeader />
	<main id="main" tabindex="-1">
		{#key page.url.pathname}
			<div in:fly={{ y: 12, duration: ms(320), opacity: 0 }}>{@render children()}</div>
		{/key}
	</main>
	<SiteFooter />
</div>

<style>
	main:focus {
		outline: none;
	}
</style>
