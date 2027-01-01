<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import Logo from '$lib/marketing/Logo.svelte';
	import { showToast, toast } from '$lib/toast.svelte';
	import { dev } from '$app/environment';
	import { afterNavigate, beforeNavigate, goto, pushState, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { gotoApp } from '$lib/navigate';
	import { appLocation, appPath, siteHref } from '$lib/site';
	import { onMount, tick, type Component } from 'svelte';
	import { backOut, cubicOut } from 'svelte/easing';
	import { flip } from 'svelte/animate';
	import { fade, fly, scale } from 'svelte/transition';
	import { briefEvent } from '@skylight/core';
	import AccountMenu from '$lib/components/AccountMenu.svelte';
	import AuthRetry from '$lib/components/AuthRetry.svelte';
	import AddClassSheet from '$lib/components/AddClassSheet.svelte';
	import ClassDetailSheet from '$lib/components/ClassDetailSheet.svelte';
	import DashboardSkeleton from '$lib/components/DashboardSkeleton.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import IncognitoToggle from '$lib/components/IncognitoToggle.svelte';
	import PeekPage from '$lib/components/PeekPage.svelte';
	import Toast from '$lib/components/Toast.svelte';
	import TutorialOverlay from '$lib/components/TutorialOverlay.svelte';
	import WhatsNewPopup from '$lib/components/WhatsNewPopup.svelte';
	import NewFeaturesPopup from '$lib/components/NewFeaturesPopup.svelte';
	import FeedbackReply from '$lib/components/FeedbackReply.svelte';
	import InstallPrompt from '$lib/components/InstallPrompt.svelte';
	import NotifyPrompt from '$lib/components/NotifyPrompt.svelte';
	import ReleaseAlert from '$lib/components/ReleaseAlert.svelte';
	import StatusBanner from '$lib/components/StatusBanner.svelte';
	import { bellNow, shortLeft } from '$lib/bell';
	import { detectPlatform, isInstalled } from '$lib/install';
	import { haptic } from '$lib/haptics';
	import { applyMotion, ms, reducedMotion } from '$lib/motion';
	import { handoff } from '$lib/peek';
	import { pickTabAnim, SHEET_CLOSE, SHEET_OPEN, TAB_ANIMS, type TabAnim, type TabAnimId, type TabMove, type Track } from '$lib/tabAnim';
	import { app } from '$lib/state.svelte';
	import { trackPageview } from '$lib/analytics';

	import Activity from './activity/+page.svelte';
	import Gpa from './gpa/+page.svelte';
	import Grades from './grades/+page.svelte';
	import Home from './+page.svelte';
	import Inbox from './inbox/+page.svelte';
	import Settings from './settings/+page.svelte';

	let { children } = $props();
	let shell = $state<HTMLElement>();

	// route.id is the pattern (/app/courses/[id]), not the resolved path, so this never leaks which course
	afterNavigate(({ to }) => trackPageview(to?.route.id));
	// resolves the swipe-back handoff once the destination is rendered
	let navDone: (() => void) | null = null;
	afterNavigate(() => {
		const r = navDone;
		navDone = null;
		if (r) void tick().then(() => requestAnimationFrame(() => r()));
	});
	// full url of the current page, a swipe-back is finished when this changes
	const locKey = $derived(page.url.pathname + page.url.search + page.url.hash);

	const main = [
		{ href: '/app', label: 'Dashboard', icon: 'dashboard' },
		{ href: '/app/grades', label: 'Grades', icon: 'gradebook' },
		{ href: '/app/gpa', label: 'GPA', icon: 'gpa-trend' },
		{ href: '/app/attendance', label: 'Attendance', icon: 'calendar-check' },
		{ href: '/app/activity', label: 'Activity', icon: 'bell' }
	] as const;

	const mobile = [
		{ href: '/app', label: 'Home', icon: 'home' },
		{ href: '/app/grades', label: 'Grades', icon: 'gradebook' },
		{ href: '/app/activity', label: 'Activity', icon: 'bell' },
		{ href: '/app/gpa', label: 'GPA', icon: 'gpa-trend' }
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
	const nav = $derived((narrow ? mobile : navWide).filter((n) => !app.hideGpa || n.href !== '/app/gpa'));

	const onPhone = ['iphone', 'ipad', 'android'].includes(detectPlatform({ ua: navigator.userAgent, touch: navigator.maxTouchPoints }).os);
	const onComputer = !isInstalled() && !onPhone;
	$effect(() => {
		if (onPhone && app.account && !app.phoneUsed) void app.markPhoneUsed();
	});
	function askPhone() {
		haptic('tap');
		app.installAsked = true;
	}

	const AUTH = ['/app/login', '/app/signup', '/app/guest', '/app/reset', '/app/handoff', '/app/goodbye'];
	const onAuth = $derived(AUTH.some((p) => appPath(page.url).startsWith(p)));
	const active = (href: string) =>
		href === '/app' ? appPath(page.url) === '/app' : appPath(page.url).startsWith(href);
	const onSettings = $derived(appPath(page.url).startsWith('/app/settings'));
	const onAdmin = $derived(appPath(page.url).startsWith('/app/admin'));
	// the settings icon sits below the tabs, so the highlight rides down to it instead of snapping back to the first tab while it fades
	let linksEl = $state<HTMLElement>();
	let setEl = $state<HTMLElement>();
	let setY = $state(0);
	$effect(() => {
		if (!toSet || !linksEl || !setEl) return;
		setY = setEl.getBoundingClientRect().top - linksEl.getBoundingClientRect().top;
	});
	// a class, not html:has(.shell), which re-matched on every hover and restyled the whole page mid animation
	$effect(() => {
		document.documentElement.classList.add('app-scale');
		return () => document.documentElement.classList.remove('app-scale');
	});
	// app.html only sets these on a full load, a client-side hop from the site needs them too
	onMount(() => {
		const vp = document.querySelector('meta[name="viewport"]');
		const was = vp?.getAttribute('content') ?? null;
		vp?.setAttribute('content', 'width=device-width, initial-scale=1, viewport-fit=cover');
		applyMotion();
		return () => {
			if (was !== null) vp?.setAttribute('content', was);
			// the url has moved on by the next task, so the site's own motion rule applies
			setTimeout(applyMotion);
		};
	});
	const onActivity = $derived(appPath(page.url).startsWith('/app/activity'));
	// usage/feedback share one key so switching them doesn't replay the page transition
	const pageKey = $derived(onAdmin ? '/app/admin' : appPath(page.url));

	// settings/admin have no neighbouring tab to slide from, set before mount so {#key pageKey} sees it
	let leavingSettings = $state(false);
	beforeNavigate((n) => {
		const fromPath = n.from ? appPath(n.from.url) : '';
		leavingSettings = fromPath.startsWith('/app/settings') || fromPath.startsWith('/app/admin');
		const toPath = n.to ? appPath(n.to.url) : '';
		if (run && toPath !== run.href) endRun();
		if (run || !n.to || n.willUnload || reducedMotion() || app.tutorialOpen || handoff.on) return;
		// ios animates its own edge swipe back, a second slide reads double
		if (narrow && n.type === 'popstate') return;
		const i = nav.findIndex((t) => t.href === fromPath);
		const j = nav.findIndex((t) => t.href === toPath);
		const openSet = toPath.startsWith('/app/settings') && !fromPath.startsWith('/app/settings');
		const closeSet = fromPath.startsWith('/app/settings') && j >= 0;
		if (!openSet && !closeSet && (i < 0 || j < 0 || i === j)) return;
		const mine = beginSlide(toPath, j > i ? -1 : 1, openSet ? 'open' : closeSet ? 'close' : 'tab');
		if (!mine) return;
		n.complete.then(
			() => arrive(mine),
			() => {
				if (run === mine) endRun();
			}
		);
	});

	const activeIdx = $derived(nav.findIndex((n) => active(n.href)));
	// settings, inbox, attendance, a course: not phone tabs, a right swipe there is "back"
	const offTab = $derived(narrow && !onAuth && activeIdx < 0);
	let tabTarget = $state<string | null>(null);
	const litIdx = $derived(tabTarget ? nav.findIndex((n) => n.href === tabTarget) : activeIdx);
	// the click sets tabTarget before the url changes, so heading there counts too or the fade starts before the ride down
	const toSet = $derived(onSettings || (tabTarget?.startsWith('/app/settings') ?? false));
	let indEl = $state<HTMLElement>();
	let indAnim: Animation | null = null;
	let lastLit = -1;
	$effect(() => {
		const to = litIdx;
		const was = lastLit;
		lastLit = to;
		if (!indEl || !linksEl || !tabAnim.stretch || narrow || reducedMotion() || was < 0 || to < 0 || was === to) return;
		const step = parseFloat(getComputedStyle(linksEl).getPropertyValue('--step')) || 52;
		const live = indAnim?.playState === 'running' ? getComputedStyle(indEl) : null;
		const y0 = live ? new DOMMatrixReadOnly(live.transform).m42 : was * step;
		const h0 = live ? parseFloat(live.height) : 44;
		const y1 = to * step;
		indAnim?.cancel();
		indAnim = indEl.animate(
			[
				{ transform: `translateY(${y0}px)`, height: `${h0}px`, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' },
				{ offset: 0.4, transform: `translateY(${Math.min(y0, y1)}px)`, height: `${Math.abs(y1 - y0) + 44}px`, easing: 'cubic-bezier(0.3, 1.6, 0.4, 1)' },
				{ transform: `translateY(${y1}px)`, height: '44px' }
			],
			{ duration: ms(320) }
		);
	});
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
		const href = set.events.every((e) => e.type === 'message') ? '/app/inbox' : '/app/activity';
		return set.events.length > 1
			? {
					title: `${set.events.length} updates`,
					line: set.events
						.map((e) => briefEvent(e).title)
						.slice(0, 3)
						.join(' · '),
					href
				}
			: { title: b.title, line: b.line, href };
	});

	// same drop as the toast, it overshoots a little on the way in
	function drop(_node: Element) {
		return {
			duration: ms(420),
			easing: backOut,
			css: (t: number, u: number) => `opacity: ${Math.min(1, t)}; transform: translateY(${u * -56}px)`
		};
	}
	// a block that is already there at hydration never plays its intro, so the banner waits for mount
	let mounted = $state(false);
	onMount(() => (mounted = true));

	// chrome's back button skips a page that left before it was clicked, so the site's redirect can't be gone back to.
	// the landing entry is kept as a marker and a fresh entry goes on top at the first click, when chrome counts it
	let siteBack = false;
	onMount(() => {
		const u = new URL(location.href);
		if (u.searchParams.get('from') !== 'site') return;
		u.searchParams.delete('from');
		replaceState(u.pathname + u.search + u.hash, { ...page.state, site: true });
		const off = () => {
			removeEventListener('pointerup', arm, true);
			removeEventListener('keydown', arm, true);
		};
		const arm = () => {
			off();
			if (!page.state.site) return;
			pushState('', {});
			siteBack = true;
		};
		addEventListener('pointerup', arm, true);
		addEventListener('keydown', arm, true);
		return off;
	});
	$effect(() => {
		if (page.state.site && siteBack) location.replace(siteHref(location.host, '/?site'));
	});
	let bannerH = $state(0);
	$effect(() => {
		toast.offset = banner && mounted && bannerH ? bannerH + 8 : 0;
	});
	$effect(() => () => (toast.offset = 0));
	// it used to stay until dismissed, now it leaves by itself, later on desktop where it is easier to catch
	const BANNER_MS = $derived(narrow ? 6000 : 20_000);
	$effect(() => {
		if (!banner) return;
		const t = setTimeout(() => app.dismissToast(), BANNER_MS);
		return () => clearTimeout(t);
	});

	// first sync died with nothing to show
	const syncFailed = $derived(!!app.syncError && !app.snapshot && !app.signingIn && !app.syncing);
	// a bad or missing skyward login needs settings, retrying won't fix it
	const credsFailed = $derived(/username or password|credentials/i.test(app.syncError));

	// a failing auto-check re-sets this every few minutes, one toast until a sync succeeds
	let toasted = '';
	$effect(() => {
		const e = app.syncError;
		if (!e) {
			if (!app.syncing) toasted = '';
			return;
		}
		if (!app.snapshot || app.outage || e === toasted) return;
		toasted = e;
		showToast(credsFailed ? `${e} If your PISD password changed, update it under Skyward login.` : e, 'error');
	});

	onMount(() => app.load());

	// scope / needs Service-Worker-Allowed on sw.js, else only /app/ subpages work offline
	onMount(() => {
		if (dev || !('serviceWorker' in navigator)) return;
		const sw = navigator.serviceWorker;
		sw.register('/app/sw.js', { scope: '/' })
			.catch(() => sw.register('/app/sw.js', { scope: '/app/' }))
			.catch(() => {});
	});

	onMount(() => {
		let real: string | null = null;
		let shown = '';
		let pacer: Worker | null = null;
		const restore = () => {
			if (real !== null && document.title === shown) document.title = real;
			real = null;
		};
		const update = () => {
			const away = !document.hasFocus();
			if (!away) {
				pacer?.terminate();
				pacer = null;
			} else if (!pacer) {
				try {
					pacer = new Worker('/app/tick.js');
					pacer.onmessage = update;
				} catch {
					/* no workers here, the slower interval below still updates it */
				}
			}
			const bell = away && app.snapshot ? bellNow(app.snapshot, new Date()) : null;
			if (!bell) return restore();
			// a page's own title lands here if it changed while the tab was in the background
			if (document.title !== shown) real = document.title;
			const { n, unit } = shortLeft(bell.secs);
			shown = `${n} ${unit} left · Skylight`;
			document.title = shown;
		};
		const t = setInterval(update, 15_000);
		window.addEventListener('blur', update);
		window.addEventListener('focus', update);
		return () => {
			clearInterval(t);
			pacer?.terminate();
			window.removeEventListener('blur', update);
			window.removeEventListener('focus', update);
			restore();
		};
	});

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
		if (app.ready && !app.snapshot && !app.serverMode && !app.signingIn && !app.syncing && !app.syncError && !app.authFailed && !onAuth)
			void gotoApp(location.hostname, '/app/login', { replaceState: true });
	});

	$effect(() => {
		if (!app.ready || !app.legacyGuest || app.serverMode) return;
		app.legacyGuest = false;
		if (!appPath(page.url).startsWith('/app/guest')) void gotoApp(location.hostname, '/app/guest', { replaceState: true });
	});

	// html has overscroll-behavior:none (see app.css), so a drag never bounces or refreshes
	// phone swipe tracks the finger 1:1, release commits on distance or flick velocity into slideTab's ease-out
	let swipeX = $state(0);
	// true while dragging and until the incoming page mounts, so peek panels cover the gap beside the snapshot
	let peeking = $state(false);
	// what a back swipe uncovers: the page stays put under the sliding one, list forces settings to its menu list
	let backTo = $state<{ view: Component; list: boolean } | null>(null);
	// locKey a committed back swipe started on, empty otherwise
	let backFrom = $state('');
	// shell class while the destination of a back swipe takes over, entrance animations are pinned to their end state
	let instant = $state(false);
	const underlay = $derived(!!backTo && peeking && (!backFrom || locKey === backFrom));
	const SWIPE_DEADZONE = 10;
	const LOCK_RATIO = 1.8; // horizontal must beat vertical by this much to take the gesture
	const COMMIT_FRACTION = 0.25; // of viewport width
	const RUBBER = 0.55; // at the ends the page stretches toward but never reaches a full width
	const FLICK_VELOCITY = 0.5; // px/ms, a quick flick commits once it has gone FLICK_MIN
	const FLICK_MIN = 40; // px
	const VELOCITY_IDLE_MS = 80; // ms, pausing before release drops stale velocity

	const SWIPE_GAP = 16; // px of empty space between two tabs mid-swipe on a phone
	const TAB_EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
	const TAB_MS = 300;
	const TAB_MIN_MS = 170;
	const TAB_SLOPE = 2.25; // TAB_EASE's starting slope, 0.72 / 0.32
	// a page that mounts late joins its entrance this far in, so the switch still ends close to on time
	const CATCH_UP_MS = 90;

	let animId = $state<TabAnimId>(pickTabAnim(null));
	$effect(() => {
		animId = pickTabAnim(page.url.searchParams.get('tabanim'));
	});
	const tabAnim = $derived(TAB_ANIMS[animId]);

	interface Pose {
		x: number;
		o: number;
	}
	type Kind = 'tab' | 'open' | 'close';
	let pose = $state<Pose | null>(null);
	let sheet = $state<Kind>('tab');
	// pageKey of the outgoing page while its snapshot stands in for it, so only that page is hidden
	let held = $state('');
	interface SlideRun {
		href: string;
		from: Pose;
		wrap: HTMLElement | null;
		el: HTMLElement | null;
		arrived: boolean;
		glide: boolean;
		then: { href: string } | null;
		anims: Animation[];
		outs: Animation[];
		spec: TabAnim;
		move: TabMove;
		t0: number;
	}
	// the real page components of the phone tabs, mounted live in the peek panels while dragging
	// they read the shared app state, so a never-visited tab renders the same as one that was
	const TAB_PAGES: Record<string, Component> = {
		'/app': Home,
		'/app/grades': Grades,
		'/app/gpa': Gpa,
		'/app/activity': Activity,
		'/app/inbox': Inbox
	};
	// fixed box over the content column, so a neighbour lines up with the page it sits next to
	let peekBox = $state({ top: 0, left: 0, width: 0 });
	let swipeArea = $state<HTMLElement>();
	let pageEl = $state<HTMLElement>();

	let gestureStartX = 0;
	let gestureStartY = 0;
	let gestureAxis: 'h' | 'none' | null = null;
	let gestureInHScroll = false;
	let navigating = false;
	// tab switch in flight, so a new click or swipe can take it over
	let run: SlideRun | null = null;
	const ghosts = new Set<Animation>();
	let lastMoveX = 0;
	let lastMoveAt = 0;
	let velocity = 0; // px/ms
	let dragBase = 0; // where swipeX was when this touch began, a new touch can grab a settling page
	let settleId = 0; // bumped to cancel a snap-back that a new touch interrupted
	const settling: { stop?: () => void } = {};

	// backOut overshoots a hair, same bounce as the feedback popup, tabs and settings/admin use their own
	function pageIn(node: Element, { duration = 340 }: { duration?: number } = {}) {
		if (reducedMotion() || handoff.on || duration === 0) return { duration: 0, css: () => '' };
		return {
			duration: ms(duration),
			easing: backOut,
			css: (t: number, u: number) => `opacity: ${Math.min(t * 2, 1)}; transform: translateY(${u * 16}px) scale(${1 - u * 0.03})`
		};
	}

	// settings/admin aren't a sideways or popup move, so a quiet fade with a hair of scale
	function settingsFade(_node: Element, { duration = 200 }: { duration?: number } = {}) {
		if (reducedMotion() || handoff.on || duration === 0) return { duration: 0, css: () => '' };
		return {
			duration: ms(duration),
			easing: cubicOut,
			css: (t: number) => `opacity: ${t}; transform: scale(${0.985 + t * 0.015})`
		};
	}

	// h.stop cancels the pending frame and resolves early, so an interrupted slide leaks nothing
	function tween(
		from: number,
		to: number,
		duration: number,
		easing: (t: number) => number,
		set: (v: number) => void,
		h?: { stop?: () => void }
	): Promise<void> {
		return new Promise((resolve) => {
			if (duration <= 0 || from === to) {
				set(to);
				resolve();
				return;
			}
			const start = performance.now();
			let id = 0;
			if (h)
				h.stop = () => {
					cancelAnimationFrame(id);
					resolve();
				};
			function frame(now: number) {
				const t = Math.min(1, (now - start) / duration);
				set(from + (to - from) * easing(t));
				if (t < 1) id = requestAnimationFrame(frame);
				else resolve();
			}
			id = requestAnimationFrame(frame);
		});
	}

	function settle(root: Element) {
		for (const a of root.getAnimations({ subtree: true }))
			if (a instanceof CSSAnimation && a.effect?.getComputedTiming().endTime !== Infinity) a.finish();
	}

	const midOrigin = (top: number): string => `50% ${innerHeight / 2 - top}px`;

	function snapshotPage(src: HTMLElement, area: HTMLElement, at: Pose, opaque: boolean): { wrap: HTMLElement; el: HTMLElement } {
		const box = area.getBoundingClientRect();
		const wrap = document.createElement('div');
		wrap.setAttribute('aria-hidden', 'true');
		wrap.inert = true;
		// spans the viewport so the copy can slide through the margins, below the nav (z-index 20); under the incoming page (2)
		// except a closing sheet, which has to stay on top until it's all the way down
		wrap.style.cssText = `position:fixed;z-index:${opaque ? 3 : 1};inset:0;overflow:hidden;pointer-events:none`;
		const el = src.cloneNode(true) as HTMLElement;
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
		const top = src.getBoundingClientRect().top;
		el.style.cssText = `position:absolute;left:${box.left}px;top:${top}px;width:${box.width}px;transform:translateX(${at.x}px);opacity:${at.o};transform-origin:${midOrigin(top)}`;
		if (opaque) el.style.cssText += `;background:var(--bg);min-height:${innerHeight}px`;
		const scrolled: [number, number, number][] = [];
		src.querySelectorAll('*').forEach((n, i) => {
			if (n.scrollTop || n.scrollLeft) scrolled.push([i, n.scrollTop, n.scrollLeft]);
		});
		wrap.append(el);
		shell?.append(wrap);
		const kids = el.querySelectorAll('*');
		for (const [i, t, l] of scrolled) kids[i]?.scrollTo(l, t);
		settle(el);
		return { wrap, el };
	}

	// damped spring back to 0 from a release velocity (px/ms), slight overshoot, h.stop cancels it where it is
	const SPRING_K = 0.0006; // stiffness per ms^2, about a quarter second to settle
	const SPRING_C = 0.042; // damping per ms, just under critical
	function spring(
		from: number,
		v0: number,
		set: (v: number) => void,
		h: { stop?: () => void }
	): Promise<void> {
		return new Promise((resolve) => {
			if (reducedMotion() || (from === 0 && v0 === 0)) {
				set(0);
				resolve();
				return;
			}
			let x = from;
			let v = v0;
			let last = performance.now();
			let id = 0;
			h.stop = () => {
				cancelAnimationFrame(id);
				resolve();
			};
			function frame(now: number) {
				const dt = Math.min(32, now - last);
				last = now;
				v += (-SPRING_K * x - SPRING_C * v) * dt;
				x += v * dt;
				if (Math.abs(x) < 0.4 && Math.abs(v) < 0.01) {
					set(0);
					resolve();
					return;
				}
				set(x);
				id = requestAnimationFrame(frame);
			}
			id = requestAnimationFrame(frame);
		});
	}

	// ends the running switch where it is, the caller decides what the visible page does next
	function endRun() {
		for (const a of ghosts) a.cancel();
		if (run) {
			for (const a of run.anims) a.cancel();
			run.wrap?.remove();
		}
		run = null;
		pose = null;
		sheet = 'tab';
		tabTarget = null;
		held = '';
		swipeX = 0;
		peeking = false;
		navigating = false;
	}

	function poseOf(el: HTMLElement): Pose {
		const c = getComputedStyle(el);
		return { x: new DOMMatrixReadOnly(c.transform).m41, o: parseFloat(c.opacity) || 0 };
	}

	function play(el: HTMLElement, tracks: readonly Track[], at: number): Animation[] {
		return tracks.map((t) => {
			const a = el.animate(t.kf, { duration: ms(t.ms), delay: ms(t.delay ?? 0), easing: t.ease, fill: 'both' });
			if (at > 0) a.currentTime = at;
			return a;
		});
	}

	function newRun(href: string, from: Pose, spec: TabAnim, move: TabMove): SlideRun {
		return { href, from, wrap: null, el: null, arrived: false, glide: false, then: null, anims: [], outs: [], spec, move, t0: performance.now() };
	}

	function beginSlide(href: string, dir: -1 | 1, kind: Kind = 'tab'): SlideRun | null {
		const prev = run;
		const area = swipeArea;
		const src = pageEl;
		if (!area || !src) return null;
		settleId++;
		settling.stop?.();
		const spec = kind === 'open' ? SHEET_OPEN : kind === 'close' ? SHEET_CLOSE : tabAnim;
		const from = prev && !prev.arrived ? prev.from : prev ? poseOf(src) : { x: swipeX, o: 1 };
		const mine = newRun(href, from, spec, { dir, w: area.clientWidth, h: innerHeight, narrow, from });
		if (prev && !prev.arrived) {
			mine.wrap = prev.wrap;
			mine.el = prev.el;
			mine.outs = prev.outs;
			mine.t0 = prev.t0;
		} else {
			if (prev) for (const a of prev.anims) a.cancel();
			const snap = snapshotPage(src, area, from, kind === 'close');
			mine.wrap = snap.wrap;
			mine.el = snap.el;
			mine.outs = play(snap.el, spec.out(mine.move), 0);
			for (const a of mine.outs) ghosts.add(a);
		}
		run = mine;
		navigating = true;
		tabTarget = href;
		held = pageKey;
		peeking = false;
		swipeX = 0;
		sheet = kind;
		pose = { x: 0, o: 0 };
		return mine;
	}

	async function arrive(mine: SlideRun) {
		await tick();
		const el = pageEl;
		if (run !== mine || !el) return;
		settle(el);
		mine.arrived = true;
		el.style.transformOrigin = midOrigin(el.getBoundingClientRect().top);
		const lag = performance.now() - mine.t0;
		mine.anims = play(el, mine.spec.in(mine.move), mine.spec.sync ? lag : Math.min(lag, ms(CATCH_UP_MS)));
		if (mine.spec.sync) for (const a of mine.outs) a.currentTime = lag;
		const { wrap, outs } = mine;
		mine.wrap = null;
		if (wrap)
			void Promise.allSettled([...outs, ...mine.anims].map((a) => a.finished)).then(() => {
				for (const a of outs) ghosts.delete(a);
				wrap.remove();
			});
		try {
			// the outgoing copy can run longer than the arrival (a closing sheet does), ending early would cancel its drop
			await Promise.all([...mine.anims, ...outs].map((a) => a.finished));
		} catch {
			return;
		}
		if (run === mine) endRun();
	}

	async function slideTab(target: { href: string }, dir: -1 | 1) {
		if (run?.glide) {
			run.then = target;
			tabTarget = target.href;
			return;
		}
		const mine = reducedMotion() ? null : beginSlide(target.href, dir);
		try {
			// mounting the next page blocks the main thread, so let the pill and the outgoing page paint first
			if (mine) await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
			if (mine && run !== mine) return;
			await gotoApp(location.hostname, target.href);
			if (mine) await arrive(mine);
		} catch (e) {
			if (!mine || run === mine) {
				endRun();
				throw e;
			}
		}
	}

	const peekAt = (side: number, x: number): string => `translateX(calc(${side * 100}% + ${side * SWIPE_GAP}px + ${x}px))`;

	async function commitSwipe(target: { href: string }, dir: -1 | 1, v0: number) {
		const area = swipeArea;
		const src = pageEl;
		const from = { x: swipeX, o: 1 };
		const mine = newRun(target.href, from, tabAnim, { dir, w: area?.clientWidth ?? 0, h: innerHeight, narrow, from });
		mine.glide = true;
		run = mine;
		navigating = true;
		tabTarget = target.href;
		const end = area ? dir * (area.clientWidth + SWIPE_GAP) : 0;
		const dist = Math.abs(end - swipeX);
		// only speed in the direction of travel carries over
		const v = Math.max(v0 * dir, 0);
		const base = TAB_MIN_MS + (TAB_MS - TAB_MIN_MS) * Math.min(1, dist / (Math.abs(end) || 1));
		const dur = ms(v > 0 ? Math.max(TAB_MIN_MS, Math.min(base, (TAB_SLOPE * dist) / v)) : base);
		try {
			if (area && src && dur > 0) {
				const move = { duration: dur, easing: TAB_EASE, fill: 'both' } as const;
				mine.anims = [src.animate({ transform: [`translateX(${swipeX}px)`, `translateX(${end}px)`] }, move)];
				for (const p of area.querySelectorAll<HTMLElement>('.pk[data-side]')) {
					const side = Number(p.dataset.side);
					mine.anims.push(p.animate({ transform: [peekAt(side, swipeX), peekAt(side, end)] }, move));
				}
				await Promise.all(mine.anims.map((a) => a.finished));
			}
			if (run !== mine) return;
			swipeX = end;
			await tick();
			for (const a of mine.anims) a.cancel();
			mine.anims = [];
			mine.glide = false;
			await gotoApp(location.hostname, target.href);
			await tick();
			if (run !== mine) return;
			if (pageEl) settle(pageEl);
			const next = mine.then;
			endRun();
			if (next && next.href !== nav[activeIdx]?.href) {
				const i = nav.findIndex((t) => t.href === next.href);
				await slideTab(next, i > activeIdx ? -1 : 1);
			}
		} catch (e) {
			if (run !== mine) return;
			endRun();
			throw e;
		}
	}

	// the tab the user was on before settings, back from the settings list returns there
	let lastTab = '/app';
	$effect(() => {
		const n = nav[activeIdx];
		if (n) lastTab = n.href;
	});
	// a settings submenu closes first (the settings page claims the event), else the last tab
	async function goBack() {
		if (onSettings && !window.dispatchEvent(new CustomEvent('skylight:settings-back', { cancelable: true }))) return;
		return gotoApp(location.hostname, lastTab);
	}

	// what sits under the page while it is swiped back, null when there is nothing to show
	function backTarget(): { view: Component; list: boolean } | null {
		const q = { open: false };
		if (onSettings) window.dispatchEvent(new CustomEvent('skylight:settings-open', { detail: q }));
		if (q.open) return { view: Settings, list: true };
		const view = TAB_PAGES[lastTab];
		return view ? { view, list: false } : null;
	}
	// the top page is already off screen, the destination takes over with no transition of its own
	async function finishBack() {
		backFrom = locKey;
		handoff.on = true;
		instant = true;
		const done = new Promise<void>((r) => {
			navDone = r;
			setTimeout(r, 900); // nothing navigated, don't hang
		});
		try {
			await goBack();
			await done;
		} finally {
			navDone = null;
			swipeX = 0;
			peeking = false;
			backFrom = '';
			backTo = null;
			handoff.on = false;
			// longest entrance animation is about 1.1s, shorter would replay the unfinished ones when the pin lifts
			setTimeout(() => (instant = false), 1500);
		}
	}

	// direction follows the tab's position in the list, down the desktop rail counts as "forward"
	async function onTabClick(e: MouseEvent, n: (typeof nav)[number], i: number) {
		if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
		// always taken over, a bare href would reload on the subdomain
		e.preventDefault();
		// already heading there is a no-op, otherwise a mid-switch click retargets from where it's at
		if (i === litIdx) return;
		// coming from settings or admin there's no neighbouring tab to slide from
		if (litIdx < 0) await gotoApp(location.hostname, n.href);
		else await slideTab(n, i > litIdx ? -1 : 1);
	}

	// don't hijack touches inside something that scrolls sideways (grades table in both view), or when the page itself does
	function startedInHScroll(el: Element | null): boolean {
		const root = document.scrollingElement ?? document.documentElement;
		if (root.scrollWidth > root.clientWidth + 1) return true;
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
		// an open sheet (the inbox reader) owns its own touches
		if (!t || page.state?.courseId || (e.target as Element | null)?.closest?.('[data-sheet]')) return;
		if (navigating) {
			if (run?.glide) {
				const x = pageEl ? poseOf(pageEl).x : 0;
				endRun();
				swipeX = x;
				peeking = true;
			} else if (run?.arrived) {
				// incoming page is mounted and sliding in, finish it on the spot so the drag starts clean
				endRun();
			} else {
				// route still swapping, nothing visible to grab yet
				gestureAxis = 'none';
				return;
			}
		}
		// grabbing a page mid snap-back: stop the spring and carry on from where it is
		settleId++;
		settling.stop?.();
		gestureAxis = null;
		dragBase = swipeX;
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
				Math.abs(dx) > Math.abs(dy) * LOCK_RATIO && !gestureInHScroll && window.innerWidth <= 760
					? 'h'
					: 'none';
			if (gestureAxis === 'h') {
				// drag starts from zero at the lock point, so the page doesn't jump by the deadzone
				gestureStartX = t.clientX - dragBase;
				const box = swipeArea?.getBoundingClientRect();
				backTo = offTab ? backTarget() : null;
				if (box)
					peekBox = {
						top: box.top + window.scrollY,
						left: box.left,
						width: box.width
					};
			} else return;
		}

		if (gestureAxis === 'h') {
			const x = t.clientX - gestureStartX;
			const backable = offTab;
			// nothing sits to their right, a leftward drag there doesn't move or peek
			if (backable && x <= 0) {
				swipeX = 0;
				peeking = false;
				velocity = 0;
				lastMoveX = t.clientX;
				lastMoveAt = performance.now();
				e.preventDefault();
				return;
			}
			peeking = true;
			const atFirst = x > 0 && activeIdx <= 0 && !backable;
			const atLast = x < 0 && (activeIdx < 0 || activeIdx >= nav.length - 1);
			const w = window.innerWidth;
			// rubber band: resistance grows with the stretch instead of a flat fraction
			const resisted =
				atFirst || atLast ? Math.sign(x) * w * (1 - 1 / ((Math.abs(x) * RUBBER) / w + 1)) : x;
			swipeX = Math.max(-(w + SWIPE_GAP), Math.min(w + SWIPE_GAP, resisted));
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
		const caught = axis !== 'h' && swipeX !== 0;
		// a sheet opening mid-gesture must not fire a tab nav underneath it
		if ((axis !== 'h' && !caught) || page.state?.courseId || navigating) {
			if (!navigating) peeking = false;
			return;
		}
		if (caught || performance.now() - lastMoveAt > VELOCITY_IDLE_MS) velocity = 0;
		const flicked = Math.abs(velocity) > FLICK_VELOCITY && Math.abs(swipeX) > FLICK_MIN;
		if (offTab && swipeX > 0 && (swipeX > window.innerWidth * COMMIT_FRACTION || (velocity > 0 && flicked))) {
			haptic('select');
			await tween(swipeX, window.innerWidth, ms(200), cubicOut, (v) => (swipeX = v), settling);
			await finishBack();
			return;
		}
		const atFirst = activeIdx <= 0;
		// off the tab list (settings, admin, attendance on a phone) there's no next tab, nav[activeIdx + 1] would be home
		const atLast = activeIdx < 0 || activeIdx >= nav.length - 1;
		const dir = swipeX < 0 ? -1 : swipeX > 0 ? 1 : velocity < 0 ? -1 : velocity > 0 ? 1 : 0;
		const blocked = (dir === -1 && atLast) || (dir === 1 && atFirst);
		const committed =
			!blocked &&
			dir !== 0 &&
			(Math.abs(swipeX) > window.innerWidth * COMMIT_FRACTION || (Math.sign(velocity) === dir && flicked));

		const target = committed ? (dir === -1 ? nav[activeIdx + 1] : nav[activeIdx - 1]) : undefined;
		if (target) {
			await commitSwipe(target, dir as -1 | 1, velocity);
		} else {
			const id = ++settleId;
			await spring(swipeX, velocity, (v) => (swipeX = v), settling);
			// a new touch bumps settleId and owns the panels from here
			if (id === settleId) peeking = false;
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

{#snippet boot()}
	<div class="boot" role="status" aria-label="Loading" out:fade={{ duration: ms(200) }}>
		<span class="spinner bootspin"></span>
	</div>
{/snippet}

{#snippet syncFail()}
	<div class="fail">
		<p class="err" role="alert">{app.syncError}</p>
		<div class="failacts">
			<button class="btn primary" type="button" onclick={() => app.beginSync()}>Try again</button>
			{#if credsFailed}<a class="btn" href="/app/settings#skyward">Update your Skyward login</a>{/if}
		</div>
	</div>
{/snippet}

<svelte:head>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

{#if onAuth}
	{#if app.ready || app.authFailed || app.outage}
		{@render children()}
	{:else}
		{@render boot()}
	{/if}
{:else if app.snapshot || app.serverMode || app.signingIn || app.syncing || app.syncError}
	<div class="shell" class:instant bind:this={shell} in:fade={{ duration: ms(350) }}>
		<nav aria-label="Main">
			<a class="me" href="/app" aria-label="Skylight home" title="Skylight">
				<Logo size={40} />
			</a>

			<div class="links" bind:this={linksEl} style:--idx={Math.max(litIdx, 0)} style:--sy="{setY}px">
				<i class="ind" class:hidden={litIdx < 0} class:toset={toSet} class:stretch={tabAnim.stretch} bind:this={indEl} aria-hidden="true"></i>
				{#each nav as n, i (n.href)}
					<a
						href={n.href}
						class:active={tabTarget ? i === litIdx : active(n.href)}
						aria-current={active(n.href) ? 'page' : undefined}
						aria-label={n.href === '/app/activity' && app.unread > 0 ? `${n.label}, ${app.unread} unread` : n.label}
						title={n.label}
						data-tab
						onclick={(e) => void onTabClick(e, n, i)}
						animate:flip={{ duration: ms(380), easing: backOut }}
						in:scale={{ start: 0.4, duration: ms(380), delay: ms(120), easing: backOut }}
						out:scale={{ start: 0.6, duration: ms(200), easing: cubicOut }}
					>
						<Icon name={n.icon} />
						<span class="navlabel">{n.label}</span>
						{#if n.href === '/app/activity' && app.unread > 0}<i
								class="badge"
								aria-hidden="true">{app.unread}</i
							>{/if}
					</a>
				{/each}
			</div>

			<div class="foot">
				<a
					bind:this={setEl}
					class="settings"
					class:active={onSettings}
					aria-current={onSettings ? 'page' : undefined}
					href="/app/settings"
					aria-label="Settings"
					onclick={() => haptic('tap')}
					title="Settings"><Icon name="settings" /></a
				>
				{#if onComputer && !app.phoneUsed}
					<button class="onphone" type="button" aria-label="On your phone" title="On your phone" onclick={askPhone}><Icon name="phone" /></button>
				{/if}
				<AccountMenu />
			</div>
		</nav>

		<main class:flush={onAdmin || onActivity}>
			{#if narrow && app.syncing && app.snapshot && !active('/app')}<i class="syncline" aria-hidden="true" transition:fade={{ duration: ms(200) }}></i>{/if}
			{#if banner && mounted}
				<div class="bannerlayer">
				<div
					class="banner popup-surface"
					role="status"
					bind:offsetHeight={bannerH}
					in:drop
					out:fly={{ y: -32, duration: ms(300), easing: cubicOut }}
				>
					<Icon name="bell" size={18} />
					<div class="text">
						<strong>{banner.title}</strong><span class="muted">{banner.line}</span>
					</div>
					<a class="btn" href={banner.href} onclick={() => app.dismissToast()}>View</a>
					<button class="x" aria-label="Dismiss" onclick={() => app.dismissToast()}
						><Icon name="x" size={16} /></button
					>
				</div>
				</div>
			{/if}

			<StatusBanner />

			<div class="swipe-area" class:sheeting={sheet === 'open'} bind:this={swipeArea}>
				{#if underlay && backTo}
					<div
						class="peek"
						inert
						style:top="{peekBox.top}px"
						style:left="{peekBox.left}px"
						style:width="{peekBox.width}px"
						aria-hidden="true"
					>
						<div class="pk"><PeekPage view={backTo.view} list={backTo.list} /></div>
					</div>
					{/if}
				{#each [{ n: peekPrev, side: -1 }, { n: peekNext, side: 1 }] as p (p.side)}
					{#if peeking && p.n}
						{@const View = TAB_PAGES[p.n.href]}
						<div
							class="peek"
							inert
							style:top="{peekBox.top}px"
							style:left="{peekBox.left}px"
							style:width="{peekBox.width}px"
							aria-hidden="true"
						>
							<div class="pk" data-side={p.side} style:transform={peekAt(p.side, swipeX)} use:settle>
								{#if View}<PeekPage view={View} />{/if}
							</div>
						</div>
					{/if}
				{/each}
				{#key pageKey}
					{@const settingsEdge = onSettings || onAdmin || leavingSettings}
					{@const chosenIn = settingsEdge ? settingsFade : pageIn}
					<div
						class="page"
						class:sliding={pose}
						class:sheet={pose && sheet === 'open'}
						class:under={pose && sheet === 'close'}
						class:switching={!!tabTarget}
						class:back={underlay}
						bind:this={pageEl}
						in:chosenIn={{ duration: tabTarget ? 0 : settingsEdge ? 200 : 340 }}
						style:visibility={held === pageKey ? 'hidden' : undefined}
						style:min-height={underlay ? `calc(100vh - ${peekBox.top}px)` : undefined}
						style:transform={pose ? `translateX(${pose.x}px)` : swipeX && (!backFrom || locKey === backFrom) ? `translateX(${swipeX}px)` : undefined}
						style:opacity={pose ? pose.o : undefined}
					>
						{#if app.snapshot || onSettings || onAdmin}
							{@render children()}
						{:else}
							<!-- no data yet: always the skeleton, a failed first sync just swaps its progress bar for the error -->
							<DashboardSkeleton failed={syncFailed ? syncFail : null} />
						{/if}
					</div>
				{/key}
			</div>
		</main>

		<ClassDetailSheet />
		{#if app.addOpen}<AddClassSheet />{/if}
	</div>

	<IncognitoToggle />
	<TutorialOverlay root={shell} />
	<WhatsNewPopup />
	<FeedbackReply />
	<ReleaseAlert />
	<NotifyPrompt />
	<InstallPrompt />
	<NewFeaturesPopup />
{:else if app.authFailed || app.outage}
	<div class="cantreach"><AuthRetry /></div>
{:else if !app.ready}
	{@render boot()}
{/if}

<Toast />

<style>
	/* text sizes are rem, so growing the root on big screens scales every font in the app; 16px up to 1600px wide,
	   about 20px at 2560, capped at 22px. percent keeps the browser's own font size setting as the base */
	:global(html.app-scale) { font-size: clamp(100%, 58.33% + 0.4167vw, 137.5%); }
	/* fixed over everything so no half-loaded page peeks out, covers the auth pages too */
	.boot {
		position: fixed;
		inset: 0;
		z-index: 50;
		display: grid;
		place-items: center;
		background: var(--bg);
		color: var(--text-3);
	}
	.bootspin { width: 22px; height: 22px; border-width: 2.5px; }
	.cantreach { display: grid; place-items: center; min-height: 100dvh; padding: 16px; }
	/* beats the global reduce rule, a frozen spinner reads as a hang */
	:global(:root[data-motion='reduce']) .bootspin { animation: spin 2.4s linear infinite !important; }
	:global(:root[data-motion='reduce']) .settings.active,
	:global(:root[data-motion='reduce']) .ind.toset.hidden { transition-delay: 0s; }
	:global(:root[data-motion='reduce']) .syncline::after { width: 100%; animation: none; opacity: 0.5; }
	.shell {
		--st: env(safe-area-inset-top, 0px);
		--sr: env(safe-area-inset-right, 0px);
		--sb: env(safe-area-inset-bottom, 0px);
		--sl: env(safe-area-inset-left, 0px);
		display: grid;
		grid-template-columns: 76px 1fr;
		min-height: 100vh;
		gap: 16px;
		padding: max(16px, var(--st)) max(16px, var(--sr)) max(16px, var(--sb)) max(16px, var(--sl));
		/* a sliding page clips at the screen edge, not the content column; clip, not hidden: hidden breaks sticky headers */
		overflow-x: clip;
	}
	/* z-index needed or animated page cards paint on top of the sticky nav's menus */
	nav {
		position: sticky;
		top: max(16px, var(--st));
		align-self: start;
		height: calc(100vh - max(16px, var(--st)) - max(16px, var(--sb)));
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
	.settings,
	.onphone {
		position: relative;
		z-index: 1;
		width: 44px;
		height: 44px;
		border-radius: var(--radius-md);
		display: grid;
		place-items: center;
		color: var(--text-3);
		transition:
			color 0.2s ease,
			transform 0.2s ease,
			background-color 0.2s ease;
	}
	/* hover only where there is one, a phone keeps :hover on the last tab tapped, so after a swipe two tabs looked selected */
	@media (hover: hover) {
		.links a:hover,
		.settings:hover,
		.onphone:hover {
			color: var(--text);
			transform: scale(1.08);
		}
	}
	.links a.active,
	.settings.active {
		color: var(--accent);
	}
	/* the fill waits for the highlight to land, both on at once read as two boxes while it overshot */
	.settings.active {
		background: color-mix(in srgb, var(--accent) 17%, var(--surface-2));
		transition:
			color 0.2s ease,
			transform 0.2s ease,
			background-color 0s linear 0.45s;
	}
	.onphone { padding: 0; background: none; border: 0; cursor: pointer; }
	.ind {
		position: absolute;
		z-index: 0;
		left: 0;
		top: 0;
		width: 44px;
		height: 44px;
		border-radius: var(--radius-md);
		background: color-mix(in srgb, var(--accent) 17%, var(--surface-2));
		transform: translateY(calc(var(--idx) * var(--step)));
		transition:
			transform 0.45s cubic-bezier(0.3, 1.25, 0.5, 1),
			opacity 0.2s ease;
	}
	/* a css transition outranks the waapi stretch, so it steps aside */
	.ind.stretch { transition: opacity 0.2s ease; }
	.ind.hidden {
		opacity: 0;
	}
	/* lands on the settings icon, then hands over to that icon's own fill in the same frame */
	.ind.toset {
		transform: translateY(var(--sy, 0px));
	}
	.ind.toset.hidden {
		transition:
			transform 0.45s cubic-bezier(0.3, 1.25, 0.5, 1),
			opacity 0s linear 0.45s;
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
		font: 600 var(--fs-sm)/16px var(--font);
		font-style: normal;
		text-align: center;
		animation: pop 0.4s cubic-bezier(0.2, 0.9, 0.3, 1.3) both;
	}

	main {
		min-width: 0;
		padding: 6px 4px 40px;
	}
	/* admin and activity pages end in a scroll fade, any padding under main would hold the content off the bottom edge, the page itself grows by the same amount */
	main.flush {
		padding-bottom: 0;
	}
	.swipe-area {
		position: relative;
		/* the browser keeps vertical scroll, sideways drags are ours */
		touch-action: pan-y;
	}
	/* fixed over the content column so the live neighbour lines up with the page, clipped to the column like the page is */
	.peek {
		position: fixed;
		bottom: 0;
		z-index: 0;
		overflow: hidden;
		pointer-events: none;
	}
	.pk { height: 100%; will-change: transform; }
	/* .peek's overflow is their scrollport, sticky sat them low and they hopped at handoff */
	.peek :global(:is(.pghead, .gpahead)) { position: relative; top: 0; }
	/* above the held snapshot (z-index 1) so the incoming page covers it */
	.page.sliding {
		position: relative;
		z-index: 2;
		will-change: transform, opacity;
	}
	.swipe-area.sheeting { overflow-y: clip; }
	.page.sheet {
		min-height: 100vh;
		background: var(--bg);
		border-radius: var(--radius) var(--radius) 0 0;
		box-shadow: var(--shadow-popup);
	}
	.page.sliding.under { z-index: 0; }
	/* opaque fill would wipe over the outgoing page as a solid bar */
	.page.sliding :global(:is(.pghead, .gpahead, .head)) { background: none; box-shadow: none; }
	.syncline {
		position: fixed;
		top: env(safe-area-inset-top, 0px);
		left: 0;
		right: 0;
		z-index: 30;
		height: 2px;
		overflow: hidden;
		pointer-events: none;
	}
	.syncline::after {
		content: '';
		position: absolute;
		inset: 0 auto 0 0;
		width: 45%;
		border-radius: 999px;
		background: var(--accent);
		animation: syncsweep 1.3s cubic-bezier(0.32, 0.72, 0, 1) infinite alternate;
	}
	@keyframes syncsweep { from { transform: translateX(-20%); } to { transform: translateX(142%); } }
	/* opaque sheet over the page it uncovers, tall enough to hide it all */
	.page.back {
		position: relative;
		z-index: 2;
		background: var(--bg);
		box-shadow: var(--shadow-popup);
	}
	/* a back handoff pins entrance animations to their end so the page under the swipe doesn't replay them */
	.shell.instant :global(*) {
		animation-delay: -60s !important;
	}
	.fail { display: flex; flex-direction: column; gap: 10px; }
	.fail p { margin: 0; }
	.failacts { display: flex; flex-wrap: wrap; gap: 8px; }
	.err {
		color: var(--bad);
	}
	/* overlay like the settings toasts, out of flow, wrapper because fly owns the banner's transform */
	.bannerlayer {
		position: fixed;
		top: calc(16px + env(safe-area-inset-top, 0px));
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
		font-size: var(--fs-sm);
	}
	.x {
		display: grid;
		place-items: center;
		flex: none;
		width: 44px;
		height: 44px;
		margin: -10px -12px -10px -6px;
		padding: 0;
		background: none;
		border: 0;
		color: var(--text-3);
		cursor: pointer;
	}

	/* between phone and desktop the rail stays but the gaps tighten, otherwise the content column gets squeezed */
	@media (min-width: 761px) and (max-width: 1024px) {
		.shell {
			grid-template-columns: 68px 1fr;
			gap: 10px;
			padding: max(12px, var(--st)) max(12px, var(--sr)) max(12px, var(--sb)) max(12px, var(--sl));
		}
		main {
			padding: 4px 2px 32px;
		}
	}
	@media (max-width: 760px) {
		.shell {
			grid-template-columns: 1fr;
			padding: max(12px, var(--st)) max(12px, var(--sr)) calc(84px + var(--sb)) max(12px, var(--sl));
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
			padding: 6px max(4px, var(--sr)) calc(6px + var(--sb)) max(4px, var(--sl));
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
			font-size: var(--fs-sm);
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
		.settings,
		.onphone {
			display: none;
		}
	}
</style>
