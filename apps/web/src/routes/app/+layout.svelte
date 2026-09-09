<script lang="ts">
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { gotoApp } from '$lib/navigate';
	import { appLocation, appPath } from '$lib/site';
	import { onMount } from 'svelte';
	import { backOut, cubicOut } from 'svelte/easing';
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
	import { ms, reducedMotion } from '$lib/motion';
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

	// phones get 4 tabs, attendance lives on a home tile and activity swaps with gpa
	const mobile = [
		{ href: '/app', label: 'Home', icon: 'home' },
		{ href: '/app/grades', label: 'Grades', icon: 'list' },
		{ href: '/app/activity', label: 'Activity', icon: 'bell' },
		{ href: '/app/gpa', label: 'GPA', icon: 'gpa' }
	] as const;

	// admin flag comes from /app/api/auth/me, the page is still gated on the server
	const adminTab = { href: '/app/admin', label: 'Admin', icon: 'shield' } as const;
	const navWide = $derived(app.features.admin ? [...main, adminTab] : main);

	// matches the nav's 760px breakpoint, swipe and tab bar must agree on which tabs are showing
	let narrow = $state(typeof matchMedia !== 'undefined' && matchMedia('(max-width: 760px)').matches);
	onMount(() => {
		const mq = matchMedia('(max-width: 760px)');
		const onChange = () => (narrow = mq.matches);
		mq.addEventListener('change', onChange);
		return () => mq.removeEventListener('change', onChange);
	});
	const nav = $derived(narrow ? mobile : navWide);

	const AUTH = ['/app/login', '/app/signup', '/app/guest', '/app/reset'];
	const onAuth = $derived(AUTH.some((p) => appPath(page.url).startsWith(p)));
	const active = (href: string) =>
		href === '/app' ? appPath(page.url) === '/app' : appPath(page.url).startsWith(href);
	const onSettings = $derived(appPath(page.url).startsWith('/app/settings'));
	const onAdmin = $derived(appPath(page.url).startsWith('/app/admin'));
	// usage/feedback share one key so switching them doesn't replay the page transition
	const pageKey = $derived(onAdmin ? '/app/admin' : appPath(page.url));

	const activeIdx = $derived(nav.findIndex((n) => active(n.href)));
	// stand-in for the next tab during a swipe, mounting real pages would refetch everything
	const peekPrev = $derived(activeIdx > 0 ? nav[activeIdx - 1] : null);
	const peekNext = $derived(
		activeIdx >= 0 && activeIdx < nav.length - 1 ? nav[activeIdx + 1] : null
	);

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

	// rewrites /app/... links to the short subdomain form before the click lands, capture phase beats sveltekit
	// data-sheet-link rows are skipped, their own onclick opens the sheet and calls appHref() itself
	function onDocClick(e: MouseEvent) {
		if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
			return;
		if (!appLocation(location.hostname).subdomain) return;
		const a = (e.target as Element).closest('a');
		if (
			!a ||
			a.target ||
			a.hasAttribute('download') ||
			a.hasAttribute('data-sheet-link') ||
			!/^\/app(\/|$)/.test(a.getAttribute('href') ?? '')
		)
			return;
		e.preventDefault();
		void gotoApp(location.hostname, a.getAttribute('href')!);
	}
	onMount(() => {
		document.addEventListener('click', onDocClick, true);
		return () => document.removeEventListener('click', onDocClick, true);
	});
	$effect(() => {
		if (app.ready && !app.snapshot && !app.serverMode && !app.signingIn && !onAuth)
			void gotoApp(location.hostname, '/app/login', { replaceState: true });
	});

	// html has overscroll-behavior:none (see app.css) so native pull-to-refresh never fires on a
	// touch device - this is the replacement, tracked by hand since it needs touchmove to be
	// non-passive (so it can hold the page still while dragging) and Svelte's onclick-style
	// attributes can't express that, only a plain addEventListener call can. a left/right swipe
	// between tabs shares the same listeners - the two gestures just lock onto whichever axis
	// the drag actually moves in, the way a native app would
	let pullY = $state(0);
	let pullActive = $state(false);
	let pullRefreshing = $state(false);
	const PULL_TRIGGER = 64;
	const PULL_MAX = 100;

	// phone home-screen physics: the page tracks the finger 1:1 (no damping) while dragging, and
	// release decides by whichever comes first - dragged past a fraction of the screen, or a quick
	// flick past a velocity threshold, the same way springboard/launcher swipes work - the actual
	// exit/enter motion is driven frame-by-frame in JS (not a CSS transition) so a flick's momentum
	// carries straight through into the page-change animation instead of snapping to one transition
	// then starting an unrelated one
	let swipeX = $state(0);
	let enterDir = $state(0); // set just before a swipe-triggered goto() so the new page starts off-canvas and slides in, instead of fighting that motion with the normal vertical fly-in
	// true only while a finger is actually down and dragging horizontally - scoped to just the raw
	// drag, not the commit/settle tween that follows, so the peek panels never have to reconcile
	// their position with the real exit/enter animation taking over once a swipe is released
	let peeking = $state(false);
	const SWIPE_DEADZONE = 8;
	const COMMIT_FRACTION = 0.16; // of viewport width
	const FLICK_VELOCITY = 0.35; // px/ms - a quick flick commits regardless of distance
	const VELOCITY_IDLE_MS = 80; // ms, pausing before release drops stale velocity

	const DESKTOP_SLIDE = 96; // px, how far a desktop tab switch travels
	let fadeSpan = $state(0); // 0 on phones (full-screen slide, no fade), the slide distance on desktop

	let gestureStartX = 0;
	let gestureStartY = 0;
	let gestureAxis: 'h' | 'v' | 'none' | null = null;
	let gestureInHScroll = false;
	let navigating = false;
	let lastMoveX = 0;
	let lastMoveAt = 0;
	let velocity = 0; // px/ms

	// a small settle-in instead of a flat rise: backOut overshoots past its resting position by a
	// hair before easing back, same bounce language as the feedback popup/trend tooltip elsewhere
	// in this app now - swipe/tap-triggered tab switches skip this entirely (slideTab below does
	// its own thing), this is only for everything else: opening a course, settings, admin
	function pageIn(node: Element, { duration = 340 }: { duration?: number } = {}) {
		if (reducedMotion() || duration === 0) return { duration: 0, css: () => '' };
		return {
			duration: ms(duration),
			easing: backOut,
			css: (t: number, u: number) => `opacity: ${Math.min(t * 2, 1)}; transform: translateY(${u * 16}px) scale(${1 - u * 0.03})`
		};
	}

	function tween(
		from: number,
		to: number,
		duration: number,
		easing: (t: number) => number,
		set: (v: number) => void
	): Promise<void> {
		return new Promise((resolve) => {
			if (duration <= 0 || from === to) {
				set(to);
				resolve();
				return;
			}
			const start = performance.now();
			function frame(now: number) {
				const t = Math.min(1, (now - start) / duration);
				set(from + (to - from) * easing(t));
				if (t < 1) requestAnimationFrame(frame);
				else resolve();
			}
			requestAnimationFrame(frame);
		});
	}

	// shared by a committed swipe and a plain tap on the tab bar: slides the current page out in
	// `dir`, swaps the route, then slides the new one in from the opposite edge with a small
	// overshoot on landing - same motion either way, a tap just starts it from 0 with no finger
	// speed to carry the exit, so that half uses a fixed duration instead of swipe's variable one
	async function slideTab(target: { href: string }, dir: -1 | 1, exitDuration: number, startX: number) {
		navigating = true;
		// a wide window sliding the whole page across a desktop monitor reads as a glitch, so there
		// it's a short slide that fades out and back in, the same direction cue at a calmer scale
		const width = narrow ? window.innerWidth : DESKTOP_SLIDE;
		fadeSpan = narrow ? 0 : width;
		swipeX = startX;
		await tween(startX, dir * width, exitDuration, cubicOut, (v) => (swipeX = v));
		enterDir = dir;
		swipeX = -dir * width;
		await goto(target.href);
		await tween(swipeX, 0, narrow ? 320 : 380, narrow ? backOut : cubicOut, (v) => (swipeX = v));
		enterDir = 0;
		fadeSpan = 0;
		navigating = false;
	}

	// direction follows the tab's position in the list, down the desktop rail counts as "forward"
	async function onTabClick(e: MouseEvent, n: (typeof nav)[number], i: number) {
		if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
		if (navigating || i === activeIdx || activeIdx < 0) return;
		e.preventDefault();
		await slideTab(n, i > activeIdx ? -1 : 1, narrow ? 200 : 170, 0);
	}

	// don't hijack touches inside something that scrolls sideways (grades table in both view)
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
		if (!t || pullRefreshing || navigating || page.state?.courseId) return;
		gestureAxis = null;
		gestureStartX = t.clientX;
		gestureStartY = t.clientY;
		gestureInHScroll = startedInHScroll(e.target as Element | null);
		lastMoveX = t.clientX;
		lastMoveAt = performance.now();
		velocity = 0;
	}
	function onGestureMove(e: TouchEvent) {
		const t = e.touches[0];
		// onGestureStart bails out above without touching gestureAxis/gestureStartX/Y whenever a
		// course sheet is open - which left those at whatever a much earlier, unrelated gesture set
		// them to. without this same guard here, this function would still run on every touchmove
		// inside the open sheet, compute dx/dy against those stale coordinates, lock a bogus axis
		// from essentially garbage numbers, and call preventDefault() - breaking the sheet's own
		// scroll, or worse, firing a real tab swipe/pull-to-refresh while the sheet is still open
		if (!t || gestureAxis === 'none' || page.state?.courseId) return;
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
			peeking = true;
			const atFirst = dx > 0 && activeIdx <= 0;
			const atLast = dx < 0 && activeIdx >= nav.length - 1;
			const resisted = atFirst || atLast ? dx * 0.3 : dx;
			swipeX = Math.max(-window.innerWidth, Math.min(window.innerWidth, resisted));
			const now = performance.now();
			const dt = now - lastMoveAt;
			if (dt > 4) {
				velocity = (t.clientX - lastMoveX) / dt;
				lastMoveX = t.clientX;
				lastMoveAt = now;
			}
			e.preventDefault();
		} else if (gestureAxis === 'v') {
			if (dy <= 0) {
				pullActive = false;
				pullY = 0;
				return;
			}
			pullActive = true;
			// soft, continuous diminishing resistance instead of a hard clamp at PULL_MAX - the pull
			// never abruptly stops, it just keeps slowing the harder you drag past it
			pullY = PULL_MAX * (1 - Math.exp((-dy * 0.5) / PULL_MAX));
			e.preventDefault();
		}
	}
	async function onGestureEnd() {
		const axis = gestureAxis;
		gestureAxis = null;
		peeking = false;
		// a course sheet opening mid-gesture (rare, but possible) shouldn't let an axis that was
		// locked before it opened go on to fire a tab navigation or a pull-to-refresh underneath it
		if (page.state?.courseId) return;
		if (axis === 'h') {
			if (performance.now() - lastMoveAt > VELOCITY_IDLE_MS) velocity = 0;
			const atFirst = activeIdx <= 0;
			const atLast = activeIdx >= nav.length - 1;
			const dir = swipeX < 0 ? -1 : swipeX > 0 ? 1 : velocity < 0 ? -1 : velocity > 0 ? 1 : 0;
			const blocked = (dir === -1 && atLast) || (dir === 1 && atFirst);
			const committed =
				!blocked &&
				dir !== 0 &&
				(Math.abs(swipeX) > window.innerWidth * COMMIT_FRACTION ||
					Math.abs(velocity) > FLICK_VELOCITY);

			const target = committed ? (dir === -1 ? nav[activeIdx + 1] : nav[activeIdx - 1]) : undefined;
			if (target) {
				const width = window.innerWidth;
				const remaining = width - Math.abs(swipeX);
				const exitDuration = Math.max(
					120,
					Math.min(220, remaining / Math.max(Math.abs(velocity), 0.5))
				);
				await slideTab(target, dir as -1 | 1, exitDuration, swipeX);
			} else {
				await tween(swipeX, 0, 220, backOut, (v) => (swipeX = v));
			}
		} else if (axis === 'v') await releasePull();
	}

	// shared by a touch release and the desktop wheel going idle
	async function releasePull() {
		pullActive = false;
		if (pullY >= PULL_TRIGGER) {
			pullRefreshing = true;
			pullY = 44;
			await syncNow();
			pullRefreshing = false;
			wheelCool = performance.now() + WHEEL_COOL_MS;
		}
		pullY = 0;
	}

	// desktop: wheel-up at the very top is the same pull, same damping curve, driven by the
	// accumulated wheel distance since a wheel has no finger to release - it counts as released
	// once the wheel goes quiet for WHEEL_IDLE_MS
	const WHEEL_IDLE_MS = 160;
	const WHEEL_COOL_MS = 500; // swallows the momentum tail of the gesture that just refreshed
	const WHEEL_SETTLE_MS = 250; // a scroll that only just reached the top is still scrolling, not pulling
	let wheelAcc = 0;
	let wheelTimer: ReturnType<typeof setTimeout> | undefined;
	let wheelCool = 0;
	let lastScrolledAt = 0;

	// something under the pointer that can still scroll up should get the wheel, not the pull
	function canScrollUp(el: Element | null): boolean {
		while (el && el !== document.body) {
			const style = getComputedStyle(el);
			if ((style.overflowY === 'auto' || style.overflowY === 'scroll') && el.scrollTop > 0) return true;
			el = el.parentElement;
		}
		return false;
	}
	function onWheel(e: WheelEvent) {
		if (pullRefreshing || navigating || page.state?.courseId || e.ctrlKey) return;
		const now = performance.now();
		const top = document.scrollingElement?.scrollTop ?? 0;
		if (top > 0 || canScrollUp(e.target as Element | null)) {
			lastScrolledAt = now;
			return;
		}
		if (now < wheelCool || now - lastScrolledAt < WHEEL_SETTLE_MS) return;
		// deltaMode 1 is lines, roughly 16px each
		const dy = -e.deltaY * (e.deltaMode === 1 ? 16 : 1);
		if (dy <= 0) {
			// scrolling back down ends the pull right away
			if (wheelAcc > 0) {
				wheelAcc = 0;
				pullActive = false;
				pullY = 0;
			}
			return;
		}
		pullActive = true;
		wheelAcc += dy;
		pullY = PULL_MAX * (1 - Math.exp((-wheelAcc * 0.5) / PULL_MAX));
		e.preventDefault();
		clearTimeout(wheelTimer);
		wheelTimer = setTimeout(() => {
			wheelAcc = 0;
			void releasePull();
		}, WHEEL_IDLE_MS);
	}
	onMount(() => {
		const opts = { passive: false };
		window.addEventListener('touchstart', onGestureStart, opts);
		window.addEventListener('touchmove', onGestureMove, opts);
		window.addEventListener('touchend', onGestureEnd);
		window.addEventListener('touchcancel', onGestureEnd);
		window.addEventListener('wheel', onWheel, opts);
		return () => {
			clearTimeout(wheelTimer);
			window.removeEventListener('wheel', onWheel);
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
				{#each nav as n, i (n.href)}
					<a
						href={n.href}
						class:active={active(n.href)}
						aria-current={active(n.href) ? 'page' : undefined}
						aria-label={n.label}
						title={n.label}
						onclick={(e) => void onTabClick(e, n, i)}
					>
						<Icon name={n.icon} />
						<span class="navlabel">{n.label}</span>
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

			<div class="swipe-area">
				{#if peeking && peekPrev}
					<div
						class="peek prev"
						style:transform="translateX(calc(-100% + {swipeX}px))"
						aria-hidden="true"
					>
						<Icon name={peekPrev.icon} size={26} />
						<span>{peekPrev.label}</span>
					</div>
				{/if}
				{#if peeking && peekNext}
					<div
						class="peek next"
						style:transform="translateX(calc(100% + {swipeX}px))"
						aria-hidden="true"
					>
						<Icon name={peekNext.icon} size={26} />
						<span>{peekNext.label}</span>
					</div>
				{/if}
				{#key pageKey}
					<div
						class="page"
						in:pageIn={enterDir === 0 ? { duration: 340 } : { duration: 0 }}
						style:transform={swipeX ? `translateX(${swipeX}px)` : undefined}
						style:opacity={fadeSpan && swipeX ? 1 - Math.min(1, Math.abs(swipeX) / fadeSpan) : undefined}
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
									>{#if app.syncing}<span class="spinner"></span>
										{syncLine || 'Syncing'}…{:else}Sync now{/if}</button
								>
							</div>
						{/if}
					</div>
				{/key}
			</div>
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
	/* phone-only tab label, the desktop rail is icon-only */
	.navlabel {
		display: none;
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
	}
	.swipe-area {
		position: relative;
		overflow-x: hidden;
		overflow-y: visible;
	}
	/* content pinned toward the edge sliding into view, centered would sit outside the visible sliver */
	.peek {
		position: absolute;
		inset: 0;
		z-index: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 8px;
		padding: 0 28px;
		color: var(--text-3);
		background: var(--surface);
		border-radius: var(--radius);
		pointer-events: none;
	}
	.peek.prev {
		justify-content: center;
		align-items: flex-end;
	}
	.peek.next {
		justify-content: center;
		align-items: flex-start;
	}
	.peek span {
		font-size: 0.85rem;
		font-weight: 600;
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
		box-shadow: 0 6px 18px rgb(0 0 0 / 0.15);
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
			gap: 0;
			border-radius: 0;
			border-width: 1px 0 0;
			padding: 6px 4px;
			z-index: 20;
		}
		.me {
			display: none;
		}
		.links {
			flex: 1;
			flex-direction: row;
			gap: 0;
		}
		/* icon above label, even share of the width, no sliding pill here (.ind is hidden) */
		.links a {
			flex: 1;
			width: auto;
			height: auto;
			display: flex;
			flex-direction: column;
			gap: 4px;
			padding: 8px 0 6px;
		}
		.navlabel {
			display: block;
			font-size: 0.7rem;
			font-weight: 600;
		}
		.ind {
			display: none;
		}
		.foot {
			flex: none;
			flex-direction: row;
			gap: 4px;
			padding-left: 6px;
		}
	}
	/* home has its own settings shortcut at this width, so the nav skips it */
	@media (max-width: 760px) {
		.settings {
			display: none;
		}
	}
</style>
