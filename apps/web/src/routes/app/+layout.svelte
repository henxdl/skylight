<script lang="ts">
	import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { gotoApp } from '$lib/navigate';
	import { appLocation, appPath } from '$lib/site';
	import { onMount, tick } from 'svelte';
	import { backOut, cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import { briefEvent } from '@skylight/core';
	import AccountMenu from '$lib/components/AccountMenu.svelte';
	import ClassDetailSheet from '$lib/components/ClassDetailSheet.svelte';
	import DashboardSkeleton from '$lib/components/DashboardSkeleton.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import IncognitoToggle from '$lib/components/IncognitoToggle.svelte';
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

	// settings/admin have no neighbouring tab to slide from, set before mount so {#key pageKey} sees it
	let leavingSettings = false;
	beforeNavigate(({ from }) => {
		const fromPath = from ? appPath(from.url) : '';
		leavingSettings = fromPath.startsWith('/app/settings') || fromPath.startsWith('/app/admin');
	});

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
			a.hasAttribute('data-tab') ||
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

	// html has overscroll-behavior:none (see app.css), so a touch drag never bounces or refreshes
	// the page. a left/right drag on a phone swipes between tabs: the page tracks the finger 1:1
	// (no damping) and release decides by whichever comes first - dragged past a fraction of the
	// screen, or a quick flick past a velocity threshold, the same way springboard/launcher swipes
	// work. the commit hands the finger's speed straight to the same spring a tap uses (slideTab)
	let swipeX = $state(0);
	// true while dragging and until the incoming page mounts, so peek panels cover the gap beside the snapshot
	let peeking = $state(false);
	const SWIPE_DEADZONE = 8;
	const COMMIT_FRACTION = 0.16; // of viewport width
	const FLICK_VELOCITY = 0.35; // px/ms, a quick flick commits regardless of distance
	const VELOCITY_IDLE_MS = 80; // ms, pausing before release drops stale velocity

	const DESKTOP_GAP = 480; // px between the pair on desktop, sliding a whole monitor across reads as a glitch
	const SPRING_W = 0.012; // rad/ms, about 350ms to settle
	const SPRING_Z = 0.82; // damping ratio, under 1 so it lands with a hair of overshoot, not a bounce
	const SPRING_MAX_MS = 700;
	const TAP_KICK = 0.0015; // x the gap per ms, a tap has no finger speed so it starts with a small push instead of from rest

	// the incoming page's offset and opacity while a tab switch runs, null otherwise
	let slide = $state<{ x: number; o: number } | null>(null);
	// pageKey of the outgoing page while its snapshot stands in for it, so only that page is hidden
	let held = $state('');
	let swipeArea = $state<HTMLElement>();
	let pageEl = $state<HTMLElement>();

	let gestureStartX = 0;
	let gestureStartY = 0;
	let gestureAxis: 'h' | 'none' | null = null;
	let gestureInHScroll = false;
	let navigating = false;
	let lastMoveX = 0;
	let lastMoveAt = 0;
	let velocity = 0; // px/ms

	// backOut overshoots a hair, same bounce as the feedback popup, tabs and settings/admin use their own
	function pageIn(node: Element, { duration = 340 }: { duration?: number } = {}) {
		if (reducedMotion() || duration === 0) return { duration: 0, css: () => '' };
		return {
			duration: ms(duration),
			easing: backOut,
			css: (t: number, u: number) => `opacity: ${Math.min(t * 2, 1)}; transform: translateY(${u * 16}px) scale(${1 - u * 0.03})`
		};
	}

	// settings/admin aren't a sideways or popup move, so a quiet fade with a hair of scale
	function settingsFade(_node: Element, { duration = 260 }: { duration?: number } = {}) {
		if (reducedMotion() || duration === 0) return { duration: 0, css: () => '' };
		return {
			duration: ms(duration),
			easing: cubicOut,
			css: (t: number) => `opacity: ${t}; transform: scale(${0.985 + t * 0.015})`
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

	// damped spring from `from` to `to`, closed form so the frame rate doesn't change the motion,
	// v0 is the starting speed in px/ms so a flick carries straight into the settle
	function spring(from: number, to: number, v0: number, set: (v: number) => void): Promise<void> {
		return new Promise((resolve) => {
			const k = SPRING_Z * SPRING_W;
			const wd = SPRING_W * Math.sqrt(1 - SPRING_Z * SPRING_Z);
			const a = from - to;
			const b = (v0 + k * a) / wd;
			const start = performance.now();
			function frame(now: number) {
				const t = now - start;
				const env = Math.exp(-k * t);
				if (t >= SPRING_MAX_MS || env * (Math.abs(a) + Math.abs(b)) < 0.3) {
					set(to);
					resolve();
					return;
				}
				set(to + env * (a * Math.cos(wd * t) + b * Math.sin(wd * t)));
				requestAnimationFrame(frame);
			}
			requestAnimationFrame(frame);
		});
	}

	// frozen copy of the page so the outgoing side keeps sliding while the route swaps
	function snapshotPage(src: HTMLElement, area: HTMLElement): { wrap: HTMLElement; el: HTMLElement } {
		const box = area.getBoundingClientRect();
		const wrap = document.createElement('div');
		wrap.setAttribute('aria-hidden', 'true');
		wrap.inert = true;
		// fixed to the visible column, below the nav (z-index 20) and the incoming page (2)
		wrap.style.cssText = `position:fixed;z-index:1;top:0;bottom:0;left:${box.left}px;width:${box.width}px;overflow:hidden;pointer-events:none`;
		const el = src.cloneNode(true) as HTMLElement;
		// reapplies the drag translate to the copy per frame
		el.style.cssText = `position:absolute;left:0;top:${src.getBoundingClientRect().top}px;width:${box.width}px`;
		for (const n of el.querySelectorAll('[id]')) n.removeAttribute('id');
		// a cloned canvas comes out blank
		const from = src.querySelectorAll('canvas');
		el.querySelectorAll('canvas').forEach((c, i) => {
			try {
				c.getContext('2d')?.drawImage(from[i]!, 0, 0);
			} catch {
				/* tainted or detached, the copy just stays blank for the length of the slide */
			}
		});
		wrap.append(el);
		return { wrap, el };
	}

	// shared by a committed swipe, a rail click and a bottom bar tap: the outgoing page is held in
	// place as a snapshot while the route swaps underneath, then both slide as one connected pair on
	// one spring - old toward the side it leaves on, new in from the side its tab sits on. startX is
	// where the finger left the page (0 for a tap) and v0 its speed, so a flick keeps its momentum
	async function slideTab(target: { href: string }, dir: -1 | 1, startX: number, v0: number) {
		navigating = true;
		const area = swipeArea;
		const src = pageEl;
		if (reducedMotion() || !area || !src) {
			try {
				await gotoApp(location.hostname, target.href);
			} finally {
				swipeX = 0;
				peeking = false;
				navigating = false;
			}
			return;
		}
		// full-width slide on a phone, a shorter one with a fade on desktop where the pair overlaps
		const gap = narrow ? area.clientWidth : Math.min(area.clientWidth, DESKTOP_GAP);
		const fade = !narrow;
		const end = dir * gap;
		const { wrap, el } = snapshotPage(src, area);
		const place = (x: number) => {
			const p = x === end ? 1 : Math.max(0, Math.min(1, (x - startX) / (end - startX)));
			el.style.transform = `translateX(${x}px)`;
			if (fade) el.style.opacity = String(1 - p);
			slide = { x: x - end, o: fade ? Math.min(1, p * 3) : 1 };
		};
		shell?.append(wrap);
		held = pageKey;
		place(startX);
		try {
			await gotoApp(location.hostname, target.href);
			await tick();
			peeking = false;
			swipeX = 0;
			// only speed in the direction of travel carries over
			const v = dir * Math.max(v0 * dir, gap * TAP_KICK);
			await spring(startX, end, v, place);
		} finally {
			wrap.remove();
			slide = null;
			held = '';
			swipeX = 0;
			peeking = false;
			navigating = false;
		}
	}

	// direction follows the tab's position in the list, down the desktop rail counts as "forward"
	async function onTabClick(e: MouseEvent, n: (typeof nav)[number], i: number) {
		if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
		// always taken over, a bare href would reload on the subdomain
		e.preventDefault();
		if (navigating || i === activeIdx) return;
		// coming from settings or admin there's no neighbouring tab to slide from
		if (activeIdx < 0) await gotoApp(location.hostname, n.href);
		else await slideTab(n, i > activeIdx ? -1 : 1, 0, 0);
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
		if (!t || navigating || page.state?.courseId) return;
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
		// bail while a course sheet is open, the gesture state is stale there and would lock a bogus axis
		if (!t || navigating || gestureAxis === 'none' || page.state?.courseId) return;
		const dx = t.clientX - gestureStartX;
		const dy = t.clientY - gestureStartY;

		if (gestureAxis === null) {
			if (Math.abs(dx) < SWIPE_DEADZONE && Math.abs(dy) < SWIPE_DEADZONE) return;
			gestureAxis =
				Math.abs(dx) > Math.abs(dy) && !gestureInHScroll && window.innerWidth <= 760 ? 'h' : 'none';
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
		}
	}
	async function onGestureEnd() {
		const axis = gestureAxis;
		gestureAxis = null;
		// a sheet opening mid-gesture must not fire a tab nav underneath it
		if (axis !== 'h' || page.state?.courseId || navigating) {
			if (!navigating) peeking = false;
			return;
		}
		if (performance.now() - lastMoveAt > VELOCITY_IDLE_MS) velocity = 0;
		const atFirst = activeIdx <= 0;
		const atLast = activeIdx >= nav.length - 1;
		const dir = swipeX < 0 ? -1 : swipeX > 0 ? 1 : velocity < 0 ? -1 : velocity > 0 ? 1 : 0;
		const blocked = (dir === -1 && atLast) || (dir === 1 && atFirst);
		const committed =
			!blocked &&
			dir !== 0 &&
			(Math.abs(swipeX) > window.innerWidth * COMMIT_FRACTION || Math.abs(velocity) > FLICK_VELOCITY);

		const target = committed ? (dir === -1 ? nav[activeIdx + 1] : nav[activeIdx - 1]) : undefined;
		if (target) await slideTab(target, dir as -1 | 1, swipeX, velocity);
		else {
			await tween(swipeX, 0, 220, backOut, (v) => (swipeX = v));
			peeking = false;
		}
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
				{#each nav as n, i (n.href)}
					<a
						href={n.href}
						class:active={active(n.href)}
						aria-current={active(n.href) ? 'page' : undefined}
						aria-label={n.label}
						title={n.label}
						data-tab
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

		<main>
			{#if banner}
				<div class="bannerlayer">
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
				</div>
			{/if}

			<div class="swipe-area" bind:this={swipeArea}>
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
					{@const settingsEdge = onSettings || onAdmin || leavingSettings}
					{@const chosenIn = settingsEdge ? settingsFade : pageIn}
					<div
						class="page"
						class:sliding={slide}
						bind:this={pageEl}
						in:chosenIn={settingsEdge ? {} : { duration: slide ? 0 : 340 }}
						style:visibility={held === pageKey ? 'hidden' : undefined}
						style:transform={slide ? `translateX(${slide.x}px)` : swipeX ? `translateX(${swipeX}px)` : undefined}
						style:opacity={slide ? slide.o : undefined}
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

	<IncognitoToggle />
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
		/* clip, not hidden: hidden makes this the scroll container and breaks sticky headers inside */
		overflow-x: clip;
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
	/* above the held snapshot (z-index 1) so the incoming page covers it */
	.page.sliding {
		position: relative;
		z-index: 2;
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
	/* overlay like the settings toasts, out of flow, wrapper because fly owns the banner's transform */
	.bannerlayer {
		position: fixed;
		top: 16px;
		left: 0;
		right: 0;
		z-index: 60;
		display: flex;
		justify-content: center;
		pointer-events: none;
	}
	.banner {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 12px 16px;
		width: min(400px, calc(100vw - 32px));
		pointer-events: auto;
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
