<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { page } from '$app/state';
	import { afterNavigate, goto } from '$app/navigation';
	import Icon from '$lib/components/Icon.svelte';
	import Logo from '$lib/marketing/Logo.svelte';
	import { PRIMARY, REPO_URL } from '$lib/marketing/nav';
	import { ms } from '$lib/motion';
	import { readTheme } from '$lib/theme';
	import { themeInfo, type Theme } from '$lib/themes';
	import { appHref } from '$lib/site';
	import { app } from '$lib/state.svelte';

	let open = $state(false);
	const appLink = (path: string) => appHref(page.url.host, path);
	let stuck = $state(false);
	let theme = $state<Theme>('dark');
	const scheme = $derived(themeInfo(theme).scheme);

	const current = (href: string) => (page.url.pathname === href ? 'page' : undefined);

	afterNavigate(() => (open = false));

	// sliding underline for the current page, measured from the active link
	let nav = $state<HTMLElement>();
	let ind = $state({ x: 0, w: 0, y: 0, on: false, ready: false });

	function measure() {
		const a = nav?.querySelector<HTMLElement>('a[aria-current="page"]');
		if (!a) {
			ind.on = false;
			return;
		}
		// 11px matches the link's horizontal padding, 7px puts the 2px bar in its bottom padding
		ind.x = a.offsetLeft + 11;
		ind.w = a.offsetWidth - 22;
		ind.y = a.offsetTop + a.offsetHeight - 7;
		ind.on = true;
		// no slide on the first placement, only on later route changes
		requestAnimationFrame(() => (ind.ready = true));
	}

	$effect(() => {
		page.url.pathname;
		if (!nav) return;
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(nav);
		return () => ro.disconnect();
	});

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

	// from another page the old content lifts away and home settles in, not a hard swap
	async function goHome(e: MouseEvent) {
		if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
			return;
		if (page.url.pathname === '/' || !ms(1)) return;
		e.preventDefault();
		const main = document.getElementById('main');
		const ease = 'cubic-bezier(0.2, 0.7, 0.2, 1)';
		await main
			?.animate(
				[
					{ opacity: 1, transform: 'none' },
					{ opacity: 0, transform: 'translateY(-14px) scale(0.99)' }
				],
				{ duration: ms(200), easing: 'ease-in', fill: 'forwards' }
			)
			.finished.catch(() => {});
		await goto('/');
		scrollTo({ top: 0 });
		main?.getAnimations().forEach((a) => a.cancel());
		main?.animate(
			[
				{ opacity: 0, transform: 'translateY(18px)' },
				{ opacity: 1, transform: 'none' }
			],
			{ duration: ms(420), easing: ease }
		);
	}

	const LABEL = {
		dark: 'Dark theme. Switch to light.',
		light: 'Light theme. Switch to dark.'
	};

	function cycleTheme() {
		theme = scheme === 'dark' ? 'light' : 'dark';
		app.setTheme(theme);
	}
</script>

<header class="top" class:stuck>
	<div class="wrap bar">
		<a class="brand" href="/" aria-label="Skylight home" onclick={goHome}>
			<Logo size={30} animate />
			<span>Skylight</span>
		</a>

		<nav class="links" aria-label="Primary" bind:this={nav}>
			{#each PRIMARY as l (l.href)}
				<a href={l.href} aria-current={current(l.href)}>{l.label}</a>
			{/each}
			<span
				class="ind"
				class:on={ind.on}
				class:ready={ind.ready}
				style:width="{ind.w}px"
				style:transform="translate({ind.x}px, {ind.y}px)"
				aria-hidden="true"
			></span>
		</nav>

		<div class="right">
			<button
				class="iconbtn"
				type="button"
				onclick={cycleTheme}
				aria-label={LABEL[scheme]}
				title={LABEL[scheme]}
			>
				<Icon name={scheme === 'light' ? 'sun' : 'moon'} size={17} />
			</button>

			<a
				class="iconbtn"
				href={REPO_URL}
				target="_blank"
				rel="noopener noreferrer"
				aria-label="Skylight on GitHub, opens in a new tab"
				title="Skylight on GitHub"
			>
				<Icon name="github" size={16} />
			</a>

			<a class="btn primary cta-desktop" href={appLink('/app/signup')}>Open Skylight</a>

			<button
				class="iconbtn menubtn"
				type="button"
				onclick={() => (open = !open)}
				aria-expanded={open}
				aria-controls="site-menu"
				aria-label={open ? 'Close menu' : 'Open menu'}
			>
				{#if open}
					<Icon name="x" size={18} />
				{:else}
					<svg
						width="18"
						height="18"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="1.8"
						stroke-linecap="round"
						aria-hidden="true"
					>
						<path d="M4 7h16M4 12h16M4 17h16" />
					</svg>
				{/if}
			</button>
		</div>
	</div>

	{#if open}
		<div class="wrap drawer" id="site-menu">
			<ul>
				{#each PRIMARY as l (l.href)}
					<li><a href={l.href} aria-current={current(l.href)}>{l.label}</a></li>
				{/each}
				<li><a href="/privacy" aria-current={current('/privacy')}>Privacy</a></li>
				<li><a href={REPO_URL} target="_blank" rel="noopener noreferrer">GitHub</a></li>
			</ul>
			<div class="drawer-cta">
				<a class="btn primary block" href={appLink('/app/signup')}>Open Skylight</a>
				<a class="btn block" href={appLink('/app/guest')}>Try as guest</a>
			</div>
		</div>
	{/if}
</header>

<style>
	.ind {
		position: absolute;
		left: 0;
		top: 0;
		height: 2px;
		border-radius: 2px;
		background: var(--text);
		opacity: 0;
		pointer-events: none;
	}
	.ind.on { opacity: 1; }
	.ind.ready {
		transition:
			transform 0.35s cubic-bezier(0.3, 1.3, 0.5, 1),
			width 0.35s cubic-bezier(0.3, 1.3, 0.5, 1),
			opacity 0.2s ease;
	}
	@media (prefers-reduced-motion: reduce) {
		.ind.ready { transition: none; }
	}
	.drawer-cta {
		display: grid;
		gap: 8px;
		margin-top: 14px;
	}
</style>
