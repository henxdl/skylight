<script lang="ts">
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { appHref, appLocation, appPath } from '$lib/site';
	import { onMount } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import { briefEvent } from '@skylight/core';
	import AccountMenu from '$lib/components/AccountMenu.svelte';
	import ClassDetailSheet from '$lib/components/ClassDetailSheet.svelte';
	import DashboardSkeleton from '$lib/components/DashboardSkeleton.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Toast from '$lib/components/Toast.svelte';
	import TutorialOverlay from '$lib/components/TutorialOverlay.svelte';
	import WhatsNewPopup from '$lib/components/WhatsNewPopup.svelte';
	import { rotateStatus } from '$lib/messages';
	import { ms } from '$lib/motion';
	import { app } from '$lib/state.svelte';
	import { trackPageview } from '$lib/analytics';

	let { children } = $props();
	let shell = $state<HTMLElement>();

	// route.id is the pattern (/app/courses/[id]), not the resolved path, so this never leaks which course
	afterNavigate(({ to }) => trackPageview(to?.route.id));

	const main = [
		{ href: '/app', label: 'Dashboard', icon: 'home' },
		{ href: '/app/grades', label: 'Grades', icon: 'list' },
		{ href: '/app/gpa', label: 'GPA', icon: 'gpa' },
		{ href: '/app/attendance', label: 'Attendance', icon: 'check' },
		{ href: '/app/activity', label: 'Activity', icon: 'bell' }
	] as const;

	// admin flag comes from /app/api/auth/me, the page is still gated on the server
	const adminTab = { href: '/app/admin', label: 'Admin', icon: 'shield' } as const;
	const nav = $derived(app.features.admin ? [...main, adminTab] : main);

	const AUTH = ['/app/login', '/app/signup', '/app/guest', '/app/reset'];
	const onAuth = $derived(AUTH.some((p) => appPath(page.url).startsWith(p)));
	const active = (href: string) =>
		href === '/app' ? appPath(page.url) === '/app' : appPath(page.url).startsWith(href);
	const onSettings = $derived(appPath(page.url).startsWith('/app/settings'));
	const onAdmin = $derived(appPath(page.url).startsWith('/app/admin'));
	// usage/feedback share one key so switching them doesn't replay this transition
	const pageKey = $derived(onAdmin ? '/app/admin' : appPath(page.url));

	const activeIdx = $derived(nav.findIndex((n) => active(n.href)));

	const banner = $derived.by(() => {
		const set = app.toast;
		const first = set?.events[0];
		if (!set || !first) return null;
		const b = briefEvent(first);
		return set.events.length > 1
			? {
					title: `${set.events.length} updates`,
					line: set.events
						.map((e) => briefEvent(e).title)
						.slice(0, 3)
						.join(' · ')
				}
			: { title: b.title, line: b.line };
	});

	let syncLine = $state('');
	$effect(() => (app.syncing ? rotateStatus((l) => (syncLine = l)) : undefined));

	async function syncNow() {
		try {
			await app.sync();
		} catch (e) {
			app.syncError = e instanceof Error ? e.message : 'Sync failed.';
		}
	}

	onMount(() => app.load());

	// every link in the app is written as a plain /app/... path, which is correct on the main site
	// but reads as a redundant app.getskylight.one/app/grades once you're already on the subdomain -
	// reroute() only changes how a url is matched to a route, never what's shown in the bar, so the
	// only way to get the short app.getskylight.one/grades form is to rewrite the href before the
	// click lands, here, once, instead of writing appHref() into every one of those links by hand
	function onDocClick(e: MouseEvent) {
		if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
			return;
		if (!appLocation(location.hostname).subdomain) return;
		const a = (e.target as Element).closest('a');
		if (!a || a.target || a.hasAttribute('download') || !/^\/app(\/|$)/.test(a.getAttribute('href') ?? ''))
			return;
		e.preventDefault();
		void goto(appHref(location.hostname, a.getAttribute('href')!));
	}
	onMount(() => {
		document.addEventListener('click', onDocClick, true);
		return () => document.removeEventListener('click', onDocClick, true);
	});
	$effect(() => {
		if (app.ready && !app.snapshot && !app.serverMode && !app.signingIn && !onAuth)
			goto(appHref(location.hostname, '/app/login'), { replaceState: true });
	});

	// html has overscroll-behavior:none, so pull-to-refresh is tracked by hand (needs a non-passive touchmove)
	let pullY = $state(0);
	let pullActive = $state(false);
	let pullRefreshing = $state(false);
	const PULL_TRIGGER = 64;
	const PULL_MAX = 100;

	let swipeX = $state(0);
	let swiping = $state(false);
	const SWIPE_DEADZONE = 10;
	const SWIPE_TRIGGER = 70;

	let gestureStartX = 0;
	let gestureStartY = 0;
	let gestureAxis: 'h' | 'v' | 'none' | null = null;
	let gestureInHScroll = false;

	// sideways scrollers (grades table in both view) keep their own touches
	function startedInHScroll(el: Element | null): boolean {
		while (el && el !== document.body) {
			const style = getComputedStyle(el);
			if (
				(style.overflowX === 'auto' || style.overflowX === 'scroll') &&
				el.scrollWidth > el.clientWidth + 1
			)
				return true;
			el = el.parentElement;
		}
		return false;
	}

	function onGestureStart(e: TouchEvent) {
		const t = e.touches[0];
		if (!t || pullRefreshing || page.state?.courseId) return;
		gestureAxis = null;
		gestureStartX = t.clientX;
		gestureStartY = t.clientY;
		gestureInHScroll = startedInHScroll(e.target as Element | null);
	}
	function onGestureMove(e: TouchEvent) {
		const t = e.touches[0];
		if (!t || gestureAxis === 'none') return;
		const dx = t.clientX - gestureStartX;
		const dy = t.clientY - gestureStartY;

		if (gestureAxis === null) {
			if (Math.abs(dx) < SWIPE_DEADZONE && Math.abs(dy) < SWIPE_DEADZONE) return;
			gestureAxis =
				Math.abs(dx) > Math.abs(dy)
					? !gestureInHScroll && window.innerWidth <= 760
						? 'h'
						: 'none'
					: (document.scrollingElement?.scrollTop ?? 0) === 0
						? 'v'
						: 'none';
		}

		if (gestureAxis === 'h') {
			const atFirst = dx > 0 && activeIdx <= 0;
			const atLast = dx < 0 && activeIdx >= nav.length - 1;
			swiping = true;
			const resisted = (atFirst || atLast ? dx * 0.2 : dx * 0.55);
			swipeX = Math.max(-140, Math.min(140, resisted));
			e.preventDefault();
		} else if (gestureAxis === 'v') {
			if (dy <= 0) {
				pullActive = false;
				pullY = 0;
				return;
			}
			pullActive = true;
			pullY = Math.min(PULL_MAX, dy * 0.5);
			e.preventDefault();
		}
	}
	async function onGestureEnd() {
		if (gestureAxis === 'h') {
			swiping = false;
			const target =
				swipeX <= -SWIPE_TRIGGER ? nav[activeIdx + 1] : swipeX >= SWIPE_TRIGGER ? nav[activeIdx - 1] : null;
			if (target) void goto(target.href);
			swipeX = 0;
		} else if (gestureAxis === 'v') {
			pullActive = false;
			if (pullY >= PULL_TRIGGER) {
				pullRefreshing = true;
				pullY = 44;
				await syncNow();
				pullRefreshing = false;
			}
			pullY = 0;
		}
		gestureAxis = null;
	}
	onMount(() => {
		const opts = { passive: false };
		window.addEventListener('touchstart', onGestureStart, opts);
		window.addEventListener('touchmove', onGestureMove, opts);
		window.addEventListener('touchend', onGestureEnd);
		window.addEventListener('touchcancel', onGestureEnd);
		return () => {
			window.removeEventListener('touchstart', onGestureStart);
			window.removeEventListener('touchmove', onGestureMove);
			window.removeEventListener('touchend', onGestureEnd);
			window.removeEventListener('touchcancel', onGestureEnd);
		};
	});
</script>

<svelte:head>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

{#if onAuth}
	{@render children()}
{:else if app.snapshot || app.serverMode || app.signingIn}
	<div class="shell" bind:this={shell} in:fade={{ duration: ms(350) }}>
		<nav aria-label="Main">
			<a class="me" href="/app" aria-label="Skylight home" title="Skylight">
				<svg viewBox="0 0 32 32" width="40" height="40" aria-hidden="true"
					><rect width="32" height="32" rx="9" fill="var(--accent)" /><path
						d="M11 7.4L23.2 9.8L23.8 24.6L6.2 21.6Z"
						fill="none"
						stroke="var(--accent-text)"
						stroke-width="2.8"
						stroke-linejoin="round"
					/><path
						d="M16.9 8.6L14.6 23"
						fill="none"
						stroke="var(--accent-text)"
						stroke-width="2.4"
						stroke-linecap="round"
					/><path
						d="M8.9 13.6L23.5 16.3"
						fill="none"
						stroke="var(--accent-text)"
						stroke-width="2.4"
						stroke-linecap="round"
					/><path
						d="M17.4 9.3L22.6 10.3L22.7 15.5L16.7 14.4Z"
						fill="var(--accent-text)"
						stroke="var(--accent-text)"
						stroke-width="1"
						stroke-linejoin="round"
					/></svg
				>
			</a>

			<div class="links" style:--idx={Math.max(activeIdx, 0)}>
				<i class="ind" class:hidden={activeIdx < 0} aria-hidden="true"></i>
				{#each nav as n (n.href)}
					<a
						href={n.href}
						class:active={active(n.href)}
						aria-current={active(n.href) ? 'page' : undefined}
						aria-label={n.label}
						title={n.label}
					>
						<Icon name={n.icon} />
						{#if n.href === '/app/activity' && app.unread > 0}<i
								class="badge"
								aria-label="{app.unread} unread">{app.unread}</i
							>{/if}
					</a>
				{/each}
			</div>

			<div class="foot">
				<a
					class="settings"
					class:active={onSettings}
					aria-current={onSettings ? 'page' : undefined}
					href="/app/settings"
					aria-label="Settings"
					title="Settings"><Icon name="settings" /></a
				>
				<AccountMenu />
			</div>
		</nav>

		{#if pullY > 0}
			<div
				class="pull-indicator"
				style:opacity={Math.min(1, pullY / PULL_TRIGGER)}
				style:transform="translate(-50%, {pullY - 32}px)"
			>
				{#if pullRefreshing}
					<span class="spinner"></span>
				{:else}
					<span
						class="arrow"
						style:transform="rotate({90 + Math.min(1, pullY / PULL_TRIGGER) * 180}deg)"
						><Icon name="arrow" size={16} /></span
					>
				{/if}
			</div>
		{/if}

		<main
			style:transform={pullY ? `translateY(${pullY}px)` : undefined}
			style:transition={pullActive ? 'none' : 'transform 0.25s cubic-bezier(0.2, 0.7, 0.2, 1)'}
		>
			{#if banner}
				<div
					class="banner popup-surface"
					role="status"
					in:fly={{ y: -16, duration: ms(380), easing: cubicOut }}
					out:fade={{ duration: ms(200) }}
				>
					<Icon name="bell" size={18} />
					<div class="text">
						<strong>{banner.title}</strong><span class="muted">{banner.line}</span>
					</div>
					<a class="btn" href="/app/activity" onclick={() => app.dismissToast()}>View</a>
					<button class="x" aria-label="Dismiss" onclick={() => app.dismissToast()}
						><Icon name="x" size={16} /></button
					>
				</div>
			{/if}

			{#key pageKey}
				<div
					class="page"
					in:fly={{ y: 16, duration: ms(340), easing: cubicOut }}
					style:transform={swipeX ? `translateX(${swipeX}px)` : undefined}
					style:transition={swiping ? 'none' : 'transform 0.25s cubic-bezier(0.2, 0.7, 0.2, 1)'}
				>
					{#if app.snapshot || onSettings || onAdmin}
						{@render children()}
					{:else if app.signingIn || app.syncing}
						<DashboardSkeleton />
					{:else}
						<div class="card first">
							<h1>Load your grades</h1>
							<p class="muted">
								Nothing has been synced to your account yet. Skylight will sign in to Skyward with
								the login you saved.
							</p>
							{#if app.syncError}<p class="err">
									{app.syncError}
									<a class="underline" href="/app/settings">Update your Skyward login</a>
								</p>{/if}
							<button class="btn primary" onclick={syncNow} disabled={app.syncing}
								>{#if app.syncing}<span class="spinner"></span> {syncLine || 'Syncing'}…{:else}Sync
									now{/if}</button
							>
						</div>
					{/if}
				</div>
			{/key}
		</main>

		<ClassDetailSheet />
	</div>

	<TutorialOverlay root={shell} />
	<Toast />
	<WhatsNewPopup />
{/if}

<style>
	.shell {
		display: grid;
		grid-template-columns: 76px 1fr;
		min-height: 100vh;
		gap: 16px;
		padding: 16px;
	}
	/* z-index needed or animated page cards paint on top of the sticky nav's menus */
	nav {
		position: sticky;
		top: 16px;
		align-self: start;
		height: calc(100vh - 32px);
		z-index: 20;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: space-between;
		padding: 14px 0;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
	}
	.me {
		display: block;
		border-radius: 50%;
		transition: transform 0.25s cubic-bezier(0.3, 1.4, 0.5, 1);
	}
	.me:hover {
		transform: scale(1.08) rotate(-3deg);
	}

	.links {
		--step: 52px;
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.links a,
	.settings {
		position: relative;
		z-index: 1;
		width: 44px;
		height: 44px;
		border-radius: 12px;
		display: grid;
		place-items: center;
		color: var(--text-3);
		transition:
			color 0.2s ease,
			transform 0.2s ease,
			background-color 0.2s ease;
	}
	.links a:hover,
	.settings:hover {
		color: var(--text);
		transform: scale(1.08);
	}
	.links a.active,
	.settings.active {
		color: var(--text);
	}
	.settings.active {
		background: var(--surface-2);
	}
	.ind {
		position: absolute;
		z-index: 0;
		left: 0;
		top: 0;
		width: 44px;
		height: 44px;
		border-radius: 12px;
		background: var(--surface-2);
		transform: translateY(calc(var(--idx) * var(--step)));
		transition:
			transform 0.45s cubic-bezier(0.3, 1.25, 0.5, 1),
			opacity 0.2s ease;
	}
	.ind.hidden {
		opacity: 0;
	}
	.foot {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
	}
	.badge {
		position: absolute;
		top: 3px;
		right: 2px;
		min-width: 16px;
		height: 16px;
		padding: 0 4px;
		border-radius: 999px;
		background: var(--accent);
		color: var(--accent-text);
		font: 600 0.65rem/16px system-ui;
		font-style: normal;
		text-align: center;
		animation: pop 0.4s cubic-bezier(0.2, 0.9, 0.3, 1.3) both;
	}

	main {
		min-width: 0;
		padding: 6px 4px 40px;
		max-width: 1400px;
	}
	.pull-indicator {
		position: fixed;
		left: 50%;
		top: 14px;
		z-index: 5;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 34px;
		height: 34px;
		border-radius: 50%;
		background: var(--surface);
		border: 1px solid var(--border);
		box-shadow: var(--shadow);
		color: var(--text-2);
		pointer-events: none;
	}
	.arrow {
		display: inline-flex;
		transition: transform 0.1s linear;
	}
	.first {
		max-width: 520px;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.first p {
		margin: 0;
	}
	.err {
		color: var(--bad);
	}
	.underline {
		text-decoration: underline;
	}
	.banner {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 12px 16px;
		margin-bottom: 16px;
	}
	.banner .text {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
	}
	.banner .text span {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		font-size: 0.85rem;
	}
	.x {
		background: none;
		border: 0;
		color: var(--text-3);
		cursor: pointer;
		padding: 4px;
	}

	/* between phone and desktop the rail stays but the gaps tighten, otherwise the content column gets squeezed */
	@media (min-width: 761px) and (max-width: 1024px) {
		.shell {
			grid-template-columns: 68px 1fr;
			gap: 10px;
			padding: 12px;
		}
		main {
			padding: 4px 2px 32px;
		}
	}
	@media (max-width: 760px) {
		.shell {
			grid-template-columns: 1fr;
			padding: 12px 12px 84px;
			gap: 0;
		}
		nav {
			position: fixed;
			inset: auto 0 0 0;
			top: auto;
			height: auto;
			flex-direction: row;
			justify-content: center;
			gap: 4px;
			border-radius: 0;
			border-width: 1px 0 0;
			padding: 8px;
			z-index: 20;
		}
		.me {
			display: none;
		}
		.links {
			--step: 44px;
			flex-direction: row;
			gap: 4px;
		}
		.links a,
		.settings,
		.ind {
			width: 40px;
			height: 40px;
		}
		.ind {
			transform: translateX(calc(var(--idx) * var(--step)));
		}
		.foot {
			flex-direction: row;
			gap: 4px;
		}
	}
	@media (max-width: 430px) {
		.settings {
			display: none;
		}
	}
</style>
