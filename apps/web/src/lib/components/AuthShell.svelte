<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script module lang="ts">
	// set while moving between auth pages, so the next shell picks up the card where this one left it
	let handoff: { h: number; dir: number } | null = null;
</script>

<script lang="ts">
	import { markArrival } from '$lib/arrival';
	import { onMount, tick, type Snippet } from 'svelte';
	import { onNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import AuthRetry from '$lib/components/AuthRetry.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import StatusBanner from '$lib/components/StatusBanner.svelte';
	import Logo from '$lib/marketing/Logo.svelte';
	import SkyLight from '$lib/marketing/SkyLight.svelte';
	import { ms, reducedMotion } from '$lib/motion';
	import { gotoApp } from '$lib/navigate';
	import { siteHref } from '$lib/site';
	import { app } from '$lib/state.svelte';

	let { children }: { children: Snippet } = $props();

	const AUTH = new Set(['/app/login', '/app/signup', '/app/reset', '/app/guest']);
	const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

	const arriving = handoff;
	handoff = null;
	const dx = arriving && !reducedMotion() ? 28 * arriving.dir : 0;

	let card = $state<HTMLDivElement>();
	let grow: Animation | null = null;
	let root = $state<HTMLDivElement>();
	let leaving: Animation | null = null;
	const AWAY = 'cubic-bezier(0.36, 0, 0.66, -0.4)';
	const AWAY_MS = 540;
	let falling = $state(false);

	// playSuccess/cancelReveal are called by the login pages' own submit handlers
	// the settings sheet's exit with a deeper lift and a longer fall, then the dashboard's own stagger rises in
	export function playSuccess(): Promise<void> {
		if (!root) return Promise.resolve();
		leaving?.cancel();
		falling = true;
		markArrival();
		const y = innerHeight - root.getBoundingClientRect().top;
		leaving = root.animate([{ transform: 'none' }, { transform: `translateY(${y}px)` }], {
			duration: ms(AWAY_MS),
			easing: AWAY,
			fill: 'forwards'
		});
		return leaving.finished.then(
			() => {},
			() => {}
		);
	}

	export function cancelReveal() {
		falling = false;
		leaving?.cancel();
		leaving = null;
	}

	function resize(from: number): void {
		if (!card) return;
		grow?.cancel();
		const to = card.offsetHeight;
		if (reducedMotion() || Math.abs(to - from) < 2) return;
		const el = card;
		// only the height animates, so clip vertically and leave the rows' sideways slide uncut
		el.style.overflowY = 'clip';
		grow = el.animate({ height: [`${from}px`, `${to}px`] }, { duration: ms(420), easing: EASE });
		grow.onfinish = () => (el.style.overflowY = '');
	}

	export async function morph(change: () => void): Promise<void> {
		const from = card?.offsetHeight ?? 0;
		change();
		await tick();
		resize(from);
	}

	export async function tryDemo(): Promise<void> {
		app.startDemo();
		await playSuccess();
		await gotoApp(location.hostname, '/app');
	}

	onNavigate(({ to }) => {
		const id = to?.route.id ?? '';
		handoff = AUTH.has(id) && card ? { h: card.offsetHeight, dir: id === '/app/login' ? -1 : 1 } : null;
	});

	// a submit navigates itself after playSuccess, redirecting here unmounts the shell mid-call
	let submitted = $state(false);

	// redirect once the quick "who am I" call resolves, the destination has its own skeleton
	$effect(() => {
		if (app.serverMode && !submitted) void gotoApp(location.hostname, '/app', { replaceState: true });
	});
	onMount(() => {
		void app.load();
		if (arriving) resize(arriving.h);
	});
</script>

<div class="auth" bind:this={root} class:falling class:calm={!!arriving} style:--dx="{dx}px" onsubmitcapture={() => (submitted = true)}>
	<a class="home" href={siteHref(page.url.host, '/')}><Icon name="back" size={16} /> Home</a>
	<div class="bg" aria-hidden="true">
		<i class="dots"></i>
		<SkyLight x="28%" y="-22%" w="82%" ratio={1.15} strength={0.2} />
	</div>

	<div class="layout">
		<main class="panel">
			<div class="brand"><Logo size={34} /> <span>Skylight</span></div>
			<StatusBanner noticeOnly />
			<div class="formcard" bind:this={card}>
				<!-- hidden until we know you're not signed in, so the form doesn't flash before the redirect -->
				{#if app.authFailed || app.outage}
					<AuthRetry ondemo={() => tryDemo()} />
				<!-- a submit signs in before its page is done (signup's password explanation), so keep it up -->
				{:else if (app.meChecked && !app.serverMode) || submitted}
					{@render children()}
				{:else}
					<div class="checking"><span class="spinner bigspinner" aria-label="Checking sign-in status"></span></div>
				{/if}
			</div>
		</main>
	</div>

</div>

<style>
	/* clip, not hidden: pgup/pgdn can still scroll an overflow:hidden box, which dragged the whole page out of place */
	.auth { position: relative; min-height: 100dvh; overflow: clip; }
	/* edges only while it falls, so it reads as a sheet lifting off the page underneath */
	.auth.falling { border-radius: 18px; background: var(--bg); box-shadow: 0 0 0 1px color-mix(in srgb, var(--text) 10%, transparent), 0 -18px 50px rgb(0 0 0 / 0.35); }

	.bg { position: absolute; inset: 0; pointer-events: none; }
	.dots { position: absolute; inset: 0; background-image: radial-gradient(color-mix(in srgb, var(--text) 9%, transparent) 1px, transparent 1.4px); background-size: 24px 24px; mask-image: linear-gradient(100deg, transparent 5%, #000 70%); -webkit-mask-image: linear-gradient(100deg, transparent 5%, #000 70%); }

	@media (max-width: 760px) { .bg :global(.sky) { left: -8%; top: -10%; width: 150%; } }

	.home { position: absolute; top: 16px; left: 16px; z-index: 2; display: inline-flex; align-items: center; gap: 4px; padding: 7px 12px 7px 8px; border-radius: 999px; border: 1px solid var(--border); background: color-mix(in srgb, var(--surface) 80%, transparent); color: var(--text-2); font-size: var(--fs-base); transition: color 0.2s ease, border-color 0.2s ease; }
	.home:hover { color: var(--text); border-color: var(--text-3); }
	.home:focus-visible { outline: 2px solid var(--text-2); outline-offset: 2px; }
	/* room above the card on phones so the home link never sits on top of it */
	.layout { position: relative; min-height: 100dvh; display: grid; align-items: center; justify-items: center; padding: 68px 16px 24px; }
	.panel { width: 100%; max-width: 420px; z-index: 1; }
	.brand { display: flex; align-items: center; gap: 12px; margin: 0 4px 24px; font-size: var(--fs-lg); font-weight: 700; letter-spacing: var(--ls-lg); }
	.formcard { padding: 0 4px; animation: rise 0.7s cubic-bezier(0.2, 0.7, 0.2, 1) both; }
	.checking { display: flex; align-items: center; justify-content: center; min-height: 200px; color: var(--text-3); }
	.bigspinner { width: 22px; height: 22px; border-width: 2.5px; }


	.calm .formcard { animation-duration: 0s; }
	.calm .bg :global(.sky svg) { animation-delay: 0s; animation-duration: 0s, 28s; }
	.calm .formcard :global(.stagger > *) { animation-name: across; animation-duration: 0.42s; }
	@keyframes across { from { opacity: 0; transform: translateX(var(--dx)); } to { opacity: 1; transform: none; } }
</style>
