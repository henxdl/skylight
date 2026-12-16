<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script module lang="ts">
	// set while moving between auth pages, so the next shell picks up the card where this one left it
	let handoff: { h: number; dir: number } | null = null;
	let born = 0;
</script>

<script lang="ts">
	import { onMount, tick, type Snippet } from 'svelte';
	import { onNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import AuthRetry from '$lib/components/AuthRetry.svelte';
	import CountUp from '$lib/components/CountUp.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import StatusBanner from '$lib/components/StatusBanner.svelte';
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
	// a remount restarts the drifting blobs, so pick them up where the last shell had them
	const age = arriving ? `${Math.round(born - performance.now())}ms` : undefined;

	let card = $state<HTMLDivElement>();
	let grow: Animation | null = null;
	let reveal = $state<{ x: number; y: number } | null>(null);
	let dur = $state(520);

	// playSuccess/cancelReveal are called by the login pages' own submit handlers
	export function playSuccess(from?: Element | null, duration = 520): Promise<void> {
		const r = from?.getBoundingClientRect();
		reveal = { x: r ? r.left + r.width / 2 : innerWidth / 2, y: r ? r.top + r.height / 2 : innerHeight / 2 };
		dur = duration;
		return new Promise((resolve) => setTimeout(resolve, ms(duration)));
	}

	export function cancelReveal() {
		reveal = null;
	}

	function resize(from: number): void {
		if (!card) return;
		grow?.cancel();
		const to = card.offsetHeight;
		if (reducedMotion() || Math.abs(to - from) < 2) return;
		const el = card;
		el.style.overflow = 'clip';
		grow = el.animate({ height: [`${from}px`, `${to}px`] }, { duration: ms(420), easing: EASE });
		grow.onfinish = () => (el.style.overflow = '');
	}

	export async function morph(change: () => void): Promise<void> {
		const from = card?.offsetHeight ?? 0;
		change();
		await tick();
		resize(from);
	}

	export async function tryDemo(from?: Element | null): Promise<void> {
		app.startDemo();
		await playSuccess(from);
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
		born ||= performance.now();
		void app.load();
		if (arriving) resize(arriving.h);
	});

	const CURVE = 'M8 112 C 38 104, 58 92, 88 98 S 138 72, 168 64 S 228 42, 258 32 S 298 22, 312 16';
</script>

<div class="auth" class:calm={!!arriving} style:--dx="{dx}px" onsubmitcapture={() => (submitted = true)}>
	<a class="home" href={siteHref(page.url.host, '/')}><Icon name="back" size={16} /> Home</a>
	<div class="bg" aria-hidden="true" style:--age={age}>
		<i class="blob b1"></i><i class="blob b2"></i><i class="blob b3"></i>
		<i class="dots"></i>
	</div>

	<div class="layout">
		<aside class="hero" aria-hidden="true">
			<a class="brand" href="/app/login" tabindex="-1">
				<svg viewBox="0 0 32 32" width="34" height="34"><rect width="32" height="32" rx="9" fill="var(--accent)" /><path d="M11 7.4L23.2 9.8L23.8 24.6L6.2 21.6Z" fill="none" stroke="var(--accent-text)" stroke-width="2.8" stroke-linejoin="round" pathLength="1" class="stroke" /><path d="M16.9 8.6L14.6 23" fill="none" stroke="var(--accent-text)" stroke-width="2.4" stroke-linecap="round" pathLength="1" class="stroke" /><path d="M8.9 13.6L23.5 16.3" fill="none" stroke="var(--accent-text)" stroke-width="2.4" stroke-linecap="round" pathLength="1" class="stroke" /><path d="M17.4 9.3L22.6 10.3L22.7 15.5L16.7 14.4Z" fill="var(--accent-text)" stroke="var(--accent-text)" stroke-width="1" stroke-linejoin="round" class="dot" /></svg>
				<span>Skylight</span>
			</a>

			<h2 class="tag rise">The better window<br />for Skyward.</h2>
			<p class="sub rise">Grades, what-if, GPA and alerts, all in one place.</p>

			<div class="mock rise">
				<div class="mock-top">
					<span class="cn">Calculus BC AP</span>
					<span class="pct"><CountUp value={98.7} suffix="%" id="auth-mock" /></span>
				</div>
				<svg viewBox="0 0 320 140" class="chart">
					<g class="grid"><line x1="0" x2="320" y1="35" y2="35" /><line x1="0" x2="320" y1="70" y2="70" /><line x1="0" x2="320" y1="105" y2="105" /></g>
					<path d="{CURVE} L312 140 L8 140 Z" class="area" />
					<path d={CURVE} pathLength="1" class="line" />
					<circle r="5" class="runner" style:offset-path="path('{CURVE}')" />
				</svg>
				<span class="chip c1">100 on Unit 2 Exam</span>
				<span class="chip c2">97.5 → 98.7</span>
				<span class="chip c3">A</span>
			</div>
		</aside>

		<main class="panel">
			<StatusBanner noticeOnly />
			<div class="formcard card" bind:this={card}>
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

	{#if reveal}
		<div class="reveal" style:--x="{reveal.x}px" style:--y="{reveal.y}px" style:--dur="{dur}ms" aria-hidden="true">
			<svg class="mark" viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
		</div>
	{/if}
</div>

<style>
	/* clip, not hidden: pgup/pgdn can still scroll an overflow:hidden box, which dragged the whole page out of place */
	.auth { position: relative; min-height: 100dvh; overflow: clip; }

	.bg { position: absolute; inset: 0; pointer-events: none; }
	.blob { position: absolute; border-radius: 50%; filter: blur(90px); opacity: 0.55; background: color-mix(in srgb, var(--text) 16%, transparent); animation: drift 22s ease-in-out infinite alternate; animation-delay: var(--age, 0s); }
	.b1 { width: 46vmax; height: 46vmax; left: -14vmax; top: -18vmax; }
	.b2 { width: 38vmax; height: 38vmax; right: -12vmax; bottom: -16vmax; animation-duration: 28s; animation-delay: calc(var(--age, 0s) - 6s); background: color-mix(in srgb, var(--good) 14%, transparent); }
	.b3 { width: 26vmax; height: 26vmax; left: 38%; top: 46%; animation-duration: 34s; animation-delay: calc(var(--age, 0s) - 12s); opacity: 0.35; }
	@keyframes drift { from { transform: translate(0, 0) scale(1); } to { transform: translate(6vmax, 5vmax) scale(1.18); } }
	.dots { position: absolute; inset: 0; background-image: radial-gradient(var(--border) 1px, transparent 1.4px); background-size: 24px 24px; mask-image: radial-gradient(ellipse at 30% 35%, #000 0%, transparent 72%); -webkit-mask-image: radial-gradient(ellipse at 30% 35%, #000 0%, transparent 72%); }

	.home { position: absolute; top: 16px; left: 16px; z-index: 2; display: inline-flex; align-items: center; gap: 4px; padding: 7px 12px 7px 8px; border-radius: 999px; border: 1px solid var(--border); background: color-mix(in srgb, var(--surface) 80%, transparent); color: var(--text-2); font-size: 0.88rem; transition: color 0.2s ease, border-color 0.2s ease; }
	.home:hover { color: var(--text); border-color: var(--text-3); }
	.home:focus-visible { outline: 2px solid var(--text-2); outline-offset: 2px; }
	/* room above the card on phones so the home link never sits on top of it */
	.layout { position: relative; min-height: 100dvh; display: grid; grid-template-columns: 1fr; align-items: center; justify-items: center; padding: 68px 16px 24px; gap: 24px; }
	.hero { display: none; }
	.panel { width: 100%; max-width: 460px; z-index: 1; }
	.formcard { padding: 30px 28px; backdrop-filter: blur(14px); background: color-mix(in srgb, var(--surface) 88%, transparent); box-shadow: 0 24px 60px rgb(0 0 0 / 0.12); animation: rise 0.7s cubic-bezier(0.2, 0.7, 0.2, 1) both; }
	.checking { display: flex; align-items: center; justify-content: center; min-height: 200px; color: var(--text-3); }
	.bigspinner { width: 22px; height: 22px; border-width: 2.5px; }

	@media (min-width: 980px) {
		.layout { grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr); padding: 48px 64px; gap: 64px; justify-items: stretch; }
		.hero { display: flex; flex-direction: column; gap: 18px; max-width: 520px; justify-self: end; z-index: 1; }
		.panel { justify-self: start; }
	}

	.brand { display: inline-flex; align-items: center; gap: 12px; font-weight: 700; font-size: 1.25rem; letter-spacing: -0.01em; margin-bottom: 18px; }
	/* frame draws first, then the two glazing bars, then the pane dot pops in */
	.brand .stroke { stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw 0.7s 0.2s ease forwards; }
	.brand .stroke:nth-of-type(2) { animation-delay: 0.55s; animation-duration: 0.4s; }
	.brand .stroke:nth-of-type(3) { animation-delay: 0.7s; animation-duration: 0.4s; }
	.brand .dot { animation: pop 0.5s 1.05s cubic-bezier(0.2, 0.9, 0.3, 1.3) both; transform-origin: 19.9px 12.4px; }
	.tag { font-size: clamp(2.2rem, 4.4vw, 3.4rem); line-height: 1.04; font-weight: 700; letter-spacing: -0.03em; margin: 0; animation-delay: 0.1s; }
	.sub { color: var(--text-2); font-size: 1.05rem; max-width: 38ch; margin: 0; animation-delay: 0.2s; }

	.mock { position: relative; margin-top: 22px; padding: 18px 20px 12px; border-radius: 20px; background: color-mix(in srgb, var(--surface) 82%, transparent); border: 1px solid var(--border); box-shadow: 0 24px 60px rgb(0 0 0 / 0.12); animation-delay: 0.35s; backdrop-filter: blur(10px); }
	.mock-top { display: flex; justify-content: space-between; align-items: baseline; }
	.cn { font-weight: 600; }
	.pct { font-size: 1.6rem; font-weight: 700; color: var(--good); font-variant-numeric: tabular-nums; }
	.chart { width: 100%; height: auto; display: block; margin-top: 6px; overflow: visible; }
	.grid line { stroke: var(--border); stroke-width: 1; }
	.line { fill: none; stroke: var(--good); stroke-width: 3; stroke-linecap: round; stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw 2.2s 0.9s cubic-bezier(0.5, 0, 0.2, 1) forwards; }
	.area { fill: color-mix(in srgb, var(--good) 14%, transparent); opacity: 0; animation: fade 1.2s 2.2s ease forwards; }
	.runner { fill: var(--good); offset-distance: 0%; opacity: 0; animation: run 2.2s 0.9s cubic-bezier(0.5, 0, 0.2, 1) forwards; filter: drop-shadow(0 0 6px var(--good)); }
	@keyframes run { 0% { offset-distance: 0%; opacity: 1; } 100% { offset-distance: 100%; opacity: 1; } }

	.chip { position: absolute; padding: 6px 12px; border-radius: 999px; font-size: 0.8rem; font-weight: 600; background: var(--surface); border: 1px solid var(--border); box-shadow: 0 8px 24px rgb(0 0 0 / 0.14); white-space: nowrap; animation: pop 0.5s cubic-bezier(0.2, 0.9, 0.3, 1.2) both, float 5s ease-in-out infinite; }
	.c1 { right: -26px; top: 88px; animation-delay: 2.6s, 3.1s; }
	.c2 { left: -30px; bottom: 34px; animation-delay: 3s, 3.6s; color: var(--good); }
	.c3 { right: 18px; bottom: -16px; animation-delay: 3.3s, 4s; width: 38px; height: 38px; display: grid; place-items: center; padding: 0; border-radius: 50%; color: var(--good); font-size: 1rem; }

	.reveal { position: fixed; inset: 0; z-index: 100; display: grid; place-items: center; background: var(--bg); color: var(--good); clip-path: circle(0px at var(--x) var(--y)); animation: expand var(--dur, 520ms) cubic-bezier(0.65, 0, 0.3, 1) forwards; }
	.mark { transform: scale(0); animation: pop 0.35s 0.12s cubic-bezier(0.2, 0.9, 0.3, 1.3) forwards; }
	@keyframes expand { to { clip-path: circle(150vmax at var(--x) var(--y)); } }

	.calm .rise, .calm .formcard, .calm .brand .stroke:nth-of-type(n), .calm .brand .dot, .calm .line, .calm .area, .calm .runner { animation-delay: 0s; animation-duration: 0s; }
	.calm .chip { animation-delay: 0s, -1s; animation-duration: 0s, 5s; }
	.calm .formcard :global(.stagger > *) { animation-name: across; animation-duration: 0.42s; }
	@keyframes across { from { opacity: 0; transform: translateX(var(--dx)); } to { opacity: 1; transform: none; } }
</style>
