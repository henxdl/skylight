<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { version } from '../../../../package.json';
	import type { Snippet } from 'svelte';
	import { untrack } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { FEEDBACK_CATEGORIES, FEEDBACK_MAX_LENGTH, loginName } from '@skylight/core';
	import Avatar from '$lib/components/Avatar.svelte';
	import Field from '$lib/components/Field.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import ThemePicker from '$lib/components/ThemePicker.svelte';
	import Select from '$lib/components/Select.svelte';
	import Toggle from '$lib/components/Toggle.svelte';
	import { DEFAULT_GPAS, type DefaultGpa } from '$lib/defaultGpa';
	import { cursorPref, setCursorPref } from '$lib/cursorPref.svelte';
	import { dopamine } from '$lib/dopamine.svelte';
	import { bezier } from '$lib/marketing/phonePose';
	import { ms, reducedMotion } from '$lib/motion';
	import { handoff, handoffMs, isPeek, peekList } from '$lib/peek';
	import { PHONE_GRADES, type PhoneGrade } from '$lib/phoneGrade';
	import { desktopSupported } from '$lib/notify';
	import { currentSubscription, disablePush, enablePush, PushBlockedError, pushSupported } from '$lib/push';
	import { gotoApp } from '$lib/navigate';
	import { app, apiCall, type Account } from '$lib/state.svelte';
	import { readGuestToken } from '$lib/guestToken';
	import { showToast } from '$lib/toast.svelte';

	// a peek is the list shown under the page being swiped away, so it ignores the url and skips every side effect
	const peek = isPeek();
	const forceList = peekList();

	// phone-only profile row, we have no school or grade level so it's name, photo and account line
	const profile = $derived(app.snapshot?.profile ?? null);
	const fname = $derived(profile ? `${profile.firstName} ${profile.lastName}`.trim() : '');
	// the avatar preview mirrors Avatar's rule, no <img> at all while hidden so the photo isn't fetched
	const avPhoto = $derived(profile?.photo && !app.hideAvatar ? profile.photo : null);
	const avInitial = $derived((fname.trim()[0] ?? 'S').toUpperCase());

	// syncError can be a raw browser message with no trailing period
	const sentence = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);

	let denied = $state(false);

	$effect(() => {
		denied = desktopSupported() && Notification.permission === 'denied';
	});

	let deskBusy = $state(false);

	async function toggleDesktop(want: boolean) {
		deskBusy = true;
		try {
			// the browser can refuse the permission ask, so this tracks app state, not the click
			await app.setDesktopAlerts(want);
		} finally {
			deskBusy = false;
		}
		denied = desktopSupported() && Notification.permission === 'denied';
		showToast('Saved.');
	}

	let busy = $state('');
	// one menu id per row, each leading to a narrower subpage
	type MenuId =
		| 'skyward'
		| 'login'
		| 'storage'
		| 'delete'
		| 'theme'
		| 'defaultgpa'
		| 'avatar'
		| 'cursor'
		| 'privacy'
		| 'push'
		| 'sync'
		| 'help';
	const menus = $derived<{ id: MenuId; label: string }[]>(
		app.account
			? [
					{ id: 'skyward', label: 'Skyward login' },
					{ id: 'login', label: 'Skylight login' },
					{ id: 'storage', label: 'Storage' },
					{ id: 'delete', label: 'Delete account' },
					{ id: 'theme', label: 'Theme' },
					{ id: 'defaultgpa', label: 'Home screen' },
					{ id: 'avatar', label: 'Profile picture' },
					{ id: 'privacy', label: 'Incognito' },
					{ id: 'push', label: 'Notifications' },
					{ id: 'sync', label: 'Sync' },
					{ id: 'help', label: 'Help' }
				]
			: [
					{ id: 'theme', label: 'Theme' },
					{ id: 'defaultgpa', label: 'Home screen' },
					{ id: 'avatar', label: 'Profile picture' },
					{ id: 'privacy', label: 'Incognito' },
					{ id: 'push', label: 'Notifications' },
					{ id: 'sync', label: 'Sync' },
					{ id: 'help', label: 'Help' }
				]
	);
	// which menu holds each setting, so links like /app/settings#password open the right one
	const SECTION_MENU: Record<string, MenuId> = {
		skyward: 'skyward',
		username: 'login',
		password: 'login',
		tier: 'storage',
		delete: 'delete',
		appearance: 'theme',
		hideavatar: 'avatar',
		cursor: 'cursor',
		defaultgpa: 'defaultgpa',
		notifications: 'push',
		desktop: 'push',
		decoys: 'privacy',
		whatsnew: 'sync',
		help: 'help',
		feedback: 'help'
	};
	// matches the shell's phone breakpoint, tracked in js so only one layout is in the dom (tour and hash links look up ids)
	let narrow = $state(typeof matchMedia !== 'undefined' && matchMedia('(max-width: 760px)').matches);
	$effect(() => {
		const mq = matchMedia('(max-width: 760px)');
		const sync = () => (narrow = mq.matches);
		sync();
		mq.addEventListener('change', sync);
		return () => mq.removeEventListener('change', sync);
	});

	// top and bottom scroll cues like the gpa page, whole page scrolls so read window.scrollY and gate the bottom one on being short of the end
	let scrolledPastTop = $state(false);
	let pageOverflowing = $state(false);
	let bodyEl = $state<HTMLDivElement | null>(null);
	let fadeTop = $state<HTMLElement | null>(null);
	let fadeBottom = $state<HTMLElement | null>(null);
	$effect(() => {
		if (peek) return;
		const dop = dopamine.on;
		const check = () => {
			const doc = document.documentElement;
			scrolledPastTop = window.scrollY > 16;
			const atBottom = window.scrollY + window.innerHeight >= doc.scrollHeight - 1;
			pageOverflowing = doc.scrollHeight > window.innerHeight + 1 && !atBottom;
			// dopamine mode masks the content against the viewport, the hidden overlays still mark where its edges are
			if (!dop || !bodyEl || !fadeTop || !fadeBottom) return;
			const y = bodyEl.getBoundingClientRect().top;
			bodyEl.style.setProperty('--fd-a', `${fadeTop.getBoundingClientRect().top - y}px`);
			bodyEl.style.setProperty('--fd-z', `${fadeBottom.getBoundingClientRect().bottom - y}px`);
		};
		check();
		window.addEventListener('scroll', check, { passive: true });
		window.addEventListener('resize', check);
		const ro = new ResizeObserver(check);
		ro.observe(document.body);
		return () => {
			window.removeEventListener('scroll', check);
			window.removeEventListener('resize', check);
			ro.disconnect();
		};
	});

	// the open menu lives in the url (?s=push) so back and links work, null means the phone list
	const urlMenu = $derived.by(() => {
		if (forceList) return null;
		const id = page.url.searchParams.get('s') ?? SECTION_MENU[page.url.hash.slice(1)];
		return menus.find((m) => m.id === id)?.id ?? null;
	});
	// the phone header names the open menu, desktop keeps the plain title
	const htitle = $derived(
		narrow && urlMenu !== null ? (menus.find((m) => m.id === urlMenu)?.label ?? 'Settings') : 'Settings'
	);
	// phone: a push, the menu slides in over the list while the list drifts a quarter left and dims, close runs it backwards
	// desktop: one sideways move, the list eases left and fades as the menu springs in from the right, back mirrors it
	// transform and opacity only, plus a flat background on the sliding menu so the list doesn't show through it
	const PUSH = bezier(0.32, 0.72, 0, 1); // fast off the mark, long soft settle
	const SPRING = bezier(0.25, 1.15, 0.45, 1); // a hair of overshoot, same feel as the nav indicator
	const off = { duration: 0 };
	// how far each page travels on desktop, the outgoing one goes a bit less so it reads as being left behind
	const SUB_X = 36;
	const LIST_X = 22;
	// a swipe-back handoff shows the destination as is, same as reduced motion
	const still = (): boolean => handoff.on || reducedMotion();
	// the leaving page drops out of flow where it stands, so the stage (and the version line under it) takes the new page's height at once instead of jumping when the outro ends
	function lift(node: Element) {
		const el = node as HTMLElement;
		el.style.top = `${el.offsetTop}px`;
		el.style.position = 'absolute';
		el.style.left = el.style.right = '0';
	}
	// an outro reversed midway reuses the same element, so put it back in flow
	function land(node: Element) {
		const el = node as HTMLElement;
		for (const p of ['position', 'top', 'left', 'right']) el.style.removeProperty(p);
	}
	// overshoot pushes t past 1, opacity just clamps
	const rise = (t: number) => Math.min(1, t * 1.4);
	function subIn(node: Element) {
		land(node);
		if (still()) return off;
		if (narrow) return { duration: ms(380), easing: PUSH, css: (_t: number, u: number) => `transform: translateX(${u * 100}%); background: var(--bg)` };
		return {
			delay: ms(40),
			duration: ms(480),
			easing: SPRING,
			css: (t: number, u: number) => `opacity: ${rise(t)}; transform: translateX(${u * SUB_X}px)`
		};
	}
	function subOut(node: Element) {
		if (still()) return off;
		lift(node);
		if (narrow) return { duration: ms(320), easing: PUSH, css: (_t: number, u: number) => `transform: translateX(${u * 100}%); background: var(--bg)` };
		return {
			duration: ms(220),
			easing: cubicOut,
			css: (t: number, u: number) => `opacity: ${t}; transform: translateX(${u * SUB_X}px) scale(${1 - u * 0.015})`
		};
	}
	// the list only ever leaves for a menu and comes back from one, so out is always "open" and in is "close"
	function listOut(node: Element) {
		if (still()) return off;
		lift(node);
		if (narrow) return { duration: ms(380), easing: PUSH, css: (_t: number, u: number) => `opacity: ${1 - u * 0.45}; transform: translateX(${u * -25}%)` };
		return {
			duration: ms(240),
			easing: cubicOut,
			css: (t: number, u: number) => `opacity: ${t}; transform: translateX(${u * -LIST_X}px) scale(${1 - u * 0.015})`
		};
	}
	function listIn(node: Element) {
		land(node);
		if (still()) return off;
		if (narrow) return { duration: ms(320), easing: PUSH, css: (_t: number, u: number) => `opacity: ${1 - u * 0.45}; transform: translateX(${u * -25}%)` };
		return {
			delay: ms(40),
			duration: ms(480),
			easing: SPRING,
			css: (t: number, u: number) => `opacity: ${rise(t)}; transform: translateX(${u * -LIST_X}px)`
		};
	}
	// tier buttons and the trust note open their own height (and the parent's flex gap) instead of popping in, slide() skips the gap
	function grow(node: Element, { delay = 0, duration = 300 }: { delay?: number; duration?: number } = {}) {
		if (reducedMotion()) return off;
		const el = node as HTMLElement;
		const cs = getComputedStyle(el);
		const h = el.offsetHeight;
		const mt = parseFloat(cs.marginTop);
		const pt = parseFloat(cs.paddingTop);
		const pb = parseFloat(cs.paddingBottom);
		const gap = el.parentElement ? parseFloat(getComputedStyle(el.parentElement).rowGap) || 0 : 0;
		return {
			delay: ms(delay),
			duration: ms(duration),
			easing: PUSH,
			css: (t: number) =>
				`overflow: hidden; height: ${h * t}px; padding-top: ${pt * t}px; padding-bottom: ${pb * t}px; margin-top: ${mt * t - gap * (1 - t)}px; opacity: ${Math.min(1, t * 2)}`
		};
	}
	// each button lifts in a beat after the one before, and leaves in reverse order
	function btnIn(_node: Element, { i = 0 }: { i?: number } = {}) {
		if (reducedMotion()) return off;
		return {
			delay: ms(80 + i * 60),
			duration: ms(360),
			easing: SPRING,
			css: (t: number, u: number) => `opacity: ${rise(t)}; transform: translateY(${u * 8}px)`
		};
	}
	function btnOut(_node: Element, { i = 0, n = 2 }: { i?: number; n?: number } = {}) {
		if (reducedMotion()) return off;
		return {
			delay: ms((n - 1 - i) * 40),
			duration: ms(140),
			easing: cubicOut,
			css: (t: number, u: number) => `opacity: ${t}; transform: translateY(${u * 6}px)`
		};
	}
	// the photo and the initial swap in the same circle, the new one pops up from small while the old one shrinks away
	function pop(_node: Element) {
		if (reducedMotion()) return off;
		return {
			duration: ms(420),
			easing: SPRING,
			css: (t: number) => `opacity: ${rise(t)}; transform: scale(${0.6 + t * 0.4})`
		};
	}
	function unpop(_node: Element) {
		if (reducedMotion()) return off;
		return { duration: ms(180), easing: cubicOut, css: (t: number) => `opacity: ${t}; transform: scale(${0.85 + t * 0.15})` };
	}
	// a menu taller or shorter than the list toggles the page scrollbar, which nudged the centred column a few px sideways
	$effect(() => {
		if (peek) return;
		const root = document.documentElement;
		root.style.scrollbarGutter = 'stable';
		return () => root.style.removeProperty('scrollbar-gutter');
	});
	// switching menus doesn't remount, so the old scroll offset would leave the new menu's top under the fade
	$effect(() => {
		if (peek) return;
		void urlMenu;
		untrack(() => {
			window.scrollTo(0, 0);
			scrolledPastTop = false;
		});
	});
	// only a menu we pushed can be popped, one opened by a link or reload has nothing to go back to
	let pushed = false;
	function openMenu(id: MenuId) {
		pushed = true;
		goto(`?s=${id}`, { keepFocus: true });
	}
	function closeMenu() {
		if (pushed) history.back();
		else goto(page.url.pathname, { replaceState: true, keepFocus: true });
	}
	// the layout's swipe-back asks first, an open menu closes instead of leaving settings
	$effect(() => {
		if (peek) return;
		const onBack = (e: Event) => {
			if (urlMenu === null) return;
			e.preventDefault();
			closeMenu();
		};
		// lets the layout ask whether a submenu is open before it picks what to show under the swipe
		const onAsk = (e: Event) => {
			if (urlMenu !== null) (e as CustomEvent<{ open: boolean }>).detail.open = true;
		};
		window.addEventListener('skylight:settings-back', onBack);
		window.addEventListener('skylight:settings-open', onAsk);
		return () => {
			window.removeEventListener('skylight:settings-back', onBack);
			window.removeEventListener('skylight:settings-open', onAsk);
		};
	});

	// the tour highlights the push row, which only exists once its subpage is open
	$effect(() => {
		if (peek || !app.tutorialOpen || untrack(() => urlMenu)) return;
		goto('?s=push', { replaceState: true, noScroll: true, keepFocus: true });
	});

	const CATEGORY_ICON: Record<
		MenuId,
		'user' | 'lock' | 'shield' | 'x' | 'sun' | 'gpa' | 'bell' | 'message' | 'refresh' | 'eye' | 'info' | 'arrow'
	> = {
		skyward: 'user',
		login: 'lock',
		storage: 'shield',
		delete: 'x',
		theme: 'sun',
		defaultgpa: 'gpa',
		avatar: 'user',
		cursor: 'arrow',
		privacy: 'eye',
		push: 'bell',
		sync: 'refresh',
		help: 'info'
	};
	const CATEGORY_DESC: Record<MenuId, string> = {
		skyward: 'Username and password',
		login: 'Change your username or password',
		storage: 'What Skylight stores, and for how long',
		delete: 'Permanently delete your account',
		theme: 'Pick a color theme',
		defaultgpa: 'Which GPA and which grade lead on the phone home screen',
		avatar: 'Show your initial instead of your photo',
		cursor: 'Use a custom mouse cursor',
		privacy: 'Fake numbers or blurred real ones',
		push: 'Phone, browser and desktop alerts',
		sync: "Remember your last sync, and what's new",
		help: 'Replay the tour, or send feedback'
	};
	const GROUPS: ReadonlyArray<{ label: string; ids: readonly MenuId[] }> = [
		{ label: 'Account', ids: ['skyward', 'login', 'storage'] },
		{ label: 'Appearance', ids: ['theme', 'defaultgpa', 'avatar', 'cursor', 'privacy'] },
		{ label: 'Alerts', ids: ['push', 'sync'] },
		{ label: 'Support', ids: ['help'] },
		{ label: 'Delete account', ids: ['delete'] }
	];
	const mgroups = $derived(
		GROUPS.map((g) => ({ label: g.label, items: menus.filter((m) => g.ids.includes(m.id)) })).filter(
			(g) => g.items.length
		)
	);

	let msg = $state<{ kind: 'ok' | 'err'; text: string } | null>(null);
	let curPw = $state('');
	let oldPw = $state('');
	let newPw = $state('');
	let newUser = $state('');
	let userPw = $state('');
	let skyUser = $state('');
	let skyPw = $state('');
	let delPw = $state('');

	// ceiling on every action, a hung step would leave busy set and make act() ignore later clicks
	async function act(name: string, fn: () => Promise<string | void>) {
		if (busy) return;
		busy = name;
		msg = null;
		try {
			const text = await Promise.race([
				fn(),
				new Promise<never>((_, reject) =>
					setTimeout(
						() => reject(new Error('That took too long. Check your connection and try again.')),
						20_000
					)
				)
			]);
			if (text) msg = { kind: 'ok', text };
		} catch (e) {
			msg = { kind: 'err', text: e instanceof Error ? e.message : 'Something went wrong.' };
		} finally {
			busy = '';
			oldPw = newPw = skyPw = delPw = curPw = userPw = '';
		}
	}

	// toggles save the moment they flip, so say so, otherwise nobody can tell it took
	const toggleDecoys = (on: boolean) => {
		app.setDecoys(on);
		showToast('Saved.');
	};
	const toggleWhatsNew = (on: boolean) => {
		app.setWhatsNew(on);
		showToast('Saved.');
	};

	const saveSkyward = () =>
		act('sky', async () => {
			skyUser = loginName(skyUser);
			await apiCall('POST', '/app/api/account/skyward', { username: skyUser, password: skyPw });
			app.syncError = '';
			await app.sync();
			return 'Skyward login saved and grades refreshed.';
		});

	const changeUser = () =>
		act('user', async () => {
			await app.changeUsername(loginName(newUser), userPw);
			newUser = '';
			return 'Username changed.';
		});

	const changePw = () =>
		act('pw', async () => {
			await apiCall('POST', '/app/api/account/password', {
				oldPassword: oldPw,
				newPassword: newPw
			});
			return 'Password changed. Other devices were signed out.';
		});

	// pendingTier is a staged choice, null = nothing staged; committing always goes through the confirm popup
	const currentTier = $derived(app.account?.tier ?? 1);
	let pendingTier = $state<1 | 2 | null>(null);
	let tierModalOpen = $state(false);
	let tierModalEl = $state<HTMLDivElement | null>(null);
	let tierPw = $state('');
	let tierErr = $state('');

	function pickTier(t: 1 | 2) {
		pendingTier = t === currentTier ? null : t;
	}

	$effect(() => {
		if (!tierModalOpen) return;
		const away = (e: PointerEvent) => {
			if (!tierModalEl?.contains(e.target as Node)) closeTierModal();
		};
		document.addEventListener('pointerdown', away, true);
		return () => document.removeEventListener('pointerdown', away, true);
	});

	let tierOpener: HTMLElement | null = null;

	function openTierModal() {
		if (!pendingTier) return;
		tierOpener = document.activeElement as HTMLElement | null;
		tierPw = '';
		tierErr = '';
		tierModalOpen = true;
	}

	function closeTierModal() {
		if (busy === 'tier') return;
		tierModalOpen = false;
		tierPw = '';
		tierErr = '';
		tierOpener?.focus();
	}

	async function confirmTierChange() {
		if (busy || !pendingTier) return;
		busy = 'tier';
		tierErr = '';
		try {
			const r = await apiCall<{ user: Account }>('POST', '/app/api/account/tier', {
				password: tierPw,
				tier: pendingTier
			});
			await app.adoptAccount(r.user);
			pendingTier = null;
			tierModalOpen = false;
			msg = { kind: 'ok', text: 'Storage option updated.' };
		} catch (e) {
			tierErr = e instanceof Error ? e.message : 'Something went wrong.';
		} finally {
			busy = '';
			tierPw = '';
		}
	}

	const deleteAccount = () =>
		act('del', async () => {
			await apiCall('POST', '/app/api/account/delete', { password: delPw });
			app.account = null;
			app.signOut(true);
			await gotoApp(location.hostname, '/app/login');
		});

	async function signOut() {
		if (app.account) await app.signOutAccount();
		else app.signOut(true);
		await gotoApp(location.hostname, '/app/login');
	}

	let pushOn = $state(false);
	const pushOk = $derived(pushSupported());
	// iphones only allow push to a home-screen web app, never to a plain safari tab
	const isIos = typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent);
	const isAndroid = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
	const installed =
		typeof matchMedia !== 'undefined' &&
		(matchMedia('(display-mode: standalone)').matches ||
			(navigator as Navigator & { standalone?: boolean }).standalone === true);

	// push is only delivered by the background job, so it needs the second storage tier
	const bgReady = $derived(app.account?.tier === 2 && app.features.backgroundSync);
	let needBgOpen = $state(false);
	let needBgEl = $state<HTMLDivElement | null>(null);

	$effect(() => {
		const ready = bgReady;
		// a leftover browser subscription means nothing once the server dropped them with the tier
		if (pushSupported())
			currentSubscription().then(
				(s) => (pushOn = ready && !!s && Notification.permission === 'granted')
			);
	});

	$effect(() => {
		if (!needBgOpen) return;
		const away = (e: PointerEvent) => {
			if (!needBgEl?.contains(e.target as Node)) needBgOpen = false;
		};
		document.addEventListener('pointerdown', away, true);
		return () => document.removeEventListener('pointerdown', away, true);
	});

	// hands off to the same password-confirm popup as the storage section
	function startBg() {
		needBgOpen = false;
		pendingTier = 2;
		openTierModal();
	}

	async function togglePush(want: boolean) {
		if (want && !bgReady) {
			needBgOpen = true;
			return;
		}
		await act('push', async () => {
			if (want) {
				try {
					await enablePush(app.features.pushPublicKey!);
				} catch (e) {
					if (!(e instanceof PushBlockedError)) throw e;
					showToast(e.message, 'warn');
					return;
				}
				pushOn = true;
				await app.refreshMe();
				showToast('Notifications enabled for this device.');
				return;
			}
			await disablePush();
			pushOn = false;
			await app.refreshMe();
			showToast('Notifications disabled for this device.');
			return;
		});
	}

	const testPush = () =>
		act('pushtest', async () => {
			await apiCall('POST', '/app/api/push/test', {});
			showToast('Test notification sent.');
			return;
		});

	// one-line description for the collapsed push row
	const pushDesc = $derived(
		!app.features.pushPublicKey
			? 'Not set up on this server'
			: !pushOk
				? isIos && !installed
					? 'Needs Skylight added to your Home Screen'
					: "This browser can't receive push"
				: bgReady
					? 'Sent when a background check finds a new grade'
					: 'Needs background alerts to turn on'
	);

	type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];
	const feedbackLabels: Record<FeedbackCategory, string> = {
		bug: 'Bug',
		idea: 'Idea',
		other: 'Other'
	};
	const fbCategoryOptions = FEEDBACK_CATEGORIES.map((c) => ({ value: c, label: feedbackLabels[c] }));
	const gpaOptions = DEFAULT_GPAS.map((g) => ({ value: g.id, label: g.label }));
	const phoneGradeOptions = PHONE_GRADES.map((g) => ({ value: g.id, label: g.label }));
	let fbCategory = $state<FeedbackCategory>('idea');
	let fbText = $state('');
	let fbBusy = $state(false);
	let fbErr = $state('');
	const fbCanSend = $derived(fbText.trim().length > 0 && !fbBusy);
	const fbNote = $derived(
		!app.account
			? "Sent with your Skyward username so the Skylight team can reply. Replies show up in Activity while you're signed in as a guest on this device."
			: 'Kept with your account.'
	);

	async function sendFeedback() {
		if (!fbCanSend) return;
		fbBusy = true;
		fbErr = '';
		try {
			await apiCall('POST', '/app/api/feedback', {
				message: fbText,
				category: fbCategory,
				...(app.account ? {} : { guestToken: readGuestToken() ?? '' })
			});
			fbText = '';
			fbCategory = 'idea';
			showToast('Thanks, your feedback was sent.');
		} catch (e) {
			fbErr = e instanceof Error ? e.message : 'Could not send feedback. Try again.';
		} finally {
			fbBusy = false;
		}
	}

	const tierNames = { 1: 'Saved & encrypted', 2: 'Background alerts' } as const;
	const tierBlurbs = {
		1: 'Your Skyward login and grades stay on the server, encrypted with a key made only from your Skylight password. Nobody, including us, can open that without it, but Skylight can only check for changes while you have it open.',
		2: "Also checks Skyward on a schedule and can alert your phone with Skylight closed. To do that without you signed in, the server keeps a second key of its own that can open your data. That's a real trade-off. See below."
	} as const;
</script>

<svelte:head><title>Settings · Skylight</title></svelte:head>

<svelte:window
	onkeydown={(e) => {
		if (e.key !== 'Escape') return;
		if (needBgOpen) needBgOpen = false;
		else if (tierModalOpen) closeTierModal();
	}}
/>

<div>
	<header class="head" class:peek>
		<div class="htitle">
			<!-- phone-only: settings isn't a bottom tab, so it needs its own way back, one step at a time -->
			{#if narrow}
				{#if urlMenu !== null}
					<button type="button" class="back" aria-label="Back to settings" onclick={closeMenu}>
						<Icon name="back" size={18} />
					</button>
				{:else}
					<a href="/app" class="back" aria-label="Back to home"><Icon name="back" size={18} /></a>
				{/if}
			{/if}
			<!-- one grid cell so the old and new title cross over without moving the header -->
			<div class="hname">
				{#key htitle}
					<h1
						in:fly={{ x: 10, duration: handoffMs(220), easing: cubicOut }}
						out:fade={{ duration: handoffMs(120) }}
					>
						{htitle}
					</h1>
				{/key}
			</div>
		</div>
		<!-- the phone header is just the back arrow and the title, the profile row in the list has the account line -->
		{#if !narrow}
			{#if app.account}
				<p class="muted">{app.account.username} · {tierNames[app.account.tier]}</p>
			{:else}
				<p class="muted">Guest mode. Your grades stay in this browser.</p>
			{/if}
		{/if}
		<!-- fades the page's own content as it scrolls up underneath the frozen header -->
		<i class="fade top pgfade" class:on={scrolledPastTop} bind:this={fadeTop} aria-hidden="true"></i>
	</header>

	<!-- the page scrolls the window, so dopamine mode masks this from the measured fade edges, modals stay outside it -->
	<div class="sbody" class:edges={!peek} class:fdt={scrolledPastTop} class:fdb={pageOverflowing} bind:this={bodyEl}>
	{#if msg}<p class="banner" class:err={msg.kind === 'err'} role="status">{msg.text}</p>{/if}
	{#if app.syncError && app.serverMode}
		<p class="banner err" role="alert">
			{sentence(app.syncError)} If your Skyward password changed, update it under Skyward login.
		</p>
	{/if}

	<!-- one setting on a subpage: label, description, then the control -->
	<!-- id is its stable id (tour and #hash links), danger tints the destructive action -->
	{#snippet setting(id: string, label: string, desc: string, body: Snippet, danger = false)}
		<div class="setting" class:danger {id}>
			<div class="shead">
				<span class="stext">
					<span class="slabel">{label}</span>
					<span class="faint sdesc">{desc}</span>
				</span>
			</div>
			<div class="sbody">
				{@render body()}
			</div>
		</div>
	{/snippet}

	{#snippet themeBody()}
		<ThemePicker onpick={() => showToast('Saved.')} />
	{/snippet}

	{#snippet hideAvatarBody()}
		<div class="avprev">
			<span class="avbox" aria-hidden="true">
				{#if avPhoto}
					<img src={avPhoto} alt="" width="46" height="46" draggable="false" in:pop out:unpop />
				{:else}
					<b in:pop out:unpop>{avInitial}</b>
				{/if}
			</span>
			<!-- one grid cell so the two lines cross over without the row changing size -->
			<span class="avtxt muted">
				{#key avPhoto === null}
					<span in:fade={{ duration: ms(220), delay: ms(60) }} out:fade={{ duration: ms(120) }}
						>{avPhoto ? 'Showing your photo' : 'Showing your initial'}</span
					>
				{/key}
			</span>
		</div>
		<Toggle
			label="Hide profile picture"
			checked={app.hideAvatar}
			onchange={(v) => {
				app.setHideAvatar(v);
				showToast('Saved.');
			}}
		>
			Show your initial instead of your Skyward photo everywhere in the app.
		</Toggle>
	{/snippet}

	{#snippet cursorBody()}
		<Toggle
			label="Custom cursor"
			checked={cursorPref.on}
			onchange={(v) => {
				setCursorPref(v);
				showToast('Saved.');
			}}
		>
			Replace the mouse pointer with a dot and a ring that follows it. Mouse and trackpad only, touch screens are not affected.
		</Toggle>
	{/snippet}

	{#snippet defaultGpaBody()}
		<label class="fb-field pick-field">
			<span class="fb-l">Home screen GPA tile leads with (phone)</span>
			<Select
				value={app.defaultGpa}
				options={gpaOptions}
				label="Home screen GPA tile"
				onchange={(v) => {
					app.setDefaultGpa(v as DefaultGpa);
					showToast('Saved.');
				}}
			/>
		</label>
		<label class="fb-field pick-field">
			<span class="fb-l">Grade each class shows on the phone home screen</span>
			<Select
				value={app.phoneGrade}
				options={phoneGradeOptions}
				label="Home screen grade"
				onchange={(v) => {
					app.setPhoneGrade(v as PhoneGrade);
					showToast('Saved.');
				}}
			/>
		</label>
	{/snippet}

	{#snippet skywardBody()}
		<p class="muted fine">
			Skylight signs in to Skyward with this. Update it when your Skyward password changes.
		</p>
		<form
			class="form"
			onsubmit={(e) => {
				e.preventDefault();
				saveSkyward();
			}}
		>
			<div class="pair">
				<Field label="Skyward username" bind:value={skyUser} disabled={!!busy} />
				<Field label="Skyward password" type="password" bind:value={skyPw} disabled={!!busy} />
			</div>
			<button class="btn" type="submit" disabled={!!busy}
				>{busy === 'sky' ? 'Checking…' : 'Save & refresh'}</button
			>
		</form>
	{/snippet}

	{#snippet usernameBody()}
		<p class="muted fine">The name you sign in to Skylight with, not your Skyward username.</p>
		<form
			class="form"
			onsubmit={(e) => {
				e.preventDefault();
				changeUser();
			}}
		>
			<div class="pair">
				<Field label="New username" bind:value={newUser} autocomplete="username" disabled={!!busy} />
				<Field
					label="Current password"
					type="password"
					bind:value={userPw}
					autocomplete="current-password"
					disabled={!!busy}
				/>
			</div>
			<button class="btn" type="submit" disabled={!!busy}
				>{busy === 'user' ? 'Saving…' : 'Change username'}</button
			>
		</form>
	{/snippet}

	{#snippet passwordBody()}
		<p class="muted fine">
			Your Skylight password, not your Skyward one. Changing it signs out other devices.
		</p>
		<form
			class="form"
			onsubmit={(e) => {
				e.preventDefault();
				changePw();
			}}
		>
			<div class="pair">
				<Field
					label="Current password"
					type="password"
					bind:value={oldPw}
					autocomplete="current-password"
					disabled={!!busy}
				/>
				<Field
					label="New password"
					hint="8+ characters"
					type="password"
					bind:value={newPw}
					autocomplete="new-password"
					minlength={8}
					disabled={!!busy}
				/>
			</div>
			<button class="btn" type="submit" disabled={!!busy}
				>{busy === 'pw' ? 'Saving…' : 'Change password'}</button
			>
		</form>
	{/snippet}

	{#snippet storageBody()}
		<p class="muted fine">
			Either way your Skyward login is encrypted. They differ in who can unlock it, and when. You
			can only be on one at a time.
		</p>
		<div class="opts" role="radiogroup" aria-label="What Skylight stores">
			{#each [1, 2] as const as t (t)}
				{@const off = t === 2 && !app.features.backgroundSync}
				{@const selected = (pendingTier ?? currentTier) === t}
				<button
					type="button"
					class="opt"
					class:sel={selected}
					class:dim={off}
					role="radio"
					aria-checked={selected}
					disabled={off}
					onclick={() => pickTier(t)}
				>
					<span class="opt-t">
						<strong>
							{tierNames[t]}
							{#if t === currentTier}<em class="badge">Current</em>{/if}
							{#if off}<em class="faint">(not enabled on this server)</em>{/if}
						</strong>
						<small>{tierBlurbs[t]}</small>
					</span>
				</button>
			{/each}
		</div>
		{#if pendingTier === 2}
			<div class="trust-note" in:grow={{ duration: 340 }} out:grow={{ duration: 220 }}>
				<strong>Before you switch:</strong> checking Skyward while you're away means the server has
				to be able to open your login without you present, so it holds a second key that can do that
				on its own. If our database and that server key were ever both exposed, a Skyward login could
				be read from them; with Saved &amp; encrypted alone, your password is the only way in, so that
				risk doesn't exist. You can switch back here any time, which deletes the extra key.
			</div>
		{/if}
		{#if pendingTier}
			<div class="acts" in:grow={{ duration: 340 }} out:grow={{ delay: 40, duration: 220 }}>
				<button
					class="btn"
					type="button"
					onclick={() => (pendingTier = null)}
					in:btnIn={{ i: 0 }}
					out:btnOut={{ i: 0 }}>Cancel</button
				>
				<button
					class="btn primary"
					type="button"
					onclick={openTierModal}
					in:btnIn={{ i: 1 }}
					out:btnOut={{ i: 1 }}>Update</button
				>
			</div>
		{/if}
	{/snippet}

	{#snippet deleteBody()}
		<p class="muted fine">
			This permanently deletes your account and everything stored for it. It can't be undone.
		</p>
		<form
			class="dform"
			onsubmit={(e) => {
				e.preventDefault();
				deleteAccount();
			}}
		>
			<Field
				label="Confirm with your Skylight password"
				type="password"
				bind:value={delPw}
				autocomplete="current-password"
				disabled={!!busy}
			/>
			<button class="btn del" type="submit" disabled={!!busy}
				>{busy === 'del' ? 'Deleting…' : 'Delete everything'}</button
			>
		</form>
	{/snippet}

	{#snippet pushBody()}
		{#if !app.features.pushPublicKey}
			<p class="faint fine">
				Push isn't set up on this server, so you'll see changes when you next open Skylight.
			</p>
		{:else if !pushOk}
			<p class="faint fine">
				{#if isIos && !installed}This iPhone can only get push notifications once Skylight is
					added to your Home Screen. See the steps below.{:else}This browser can't receive push
					notifications.{/if}
			</p>
		{:else}
			<Toggle
				label="Push notifications"
				checked={pushOn}
				busy={busy === 'push'}
				disabled={!!busy}
				onchange={togglePush}
			>
				{#if bgReady}Sent to this browser when a background check finds a new grade, even
					with it closed. Encrypted so the push service can't read it. {app.pushDevices} device{app.pushDevices ===
					1
						? ''
						: 's'} registered.{#if app.pushDevices > 1}
						{pushOn ? 'Enabled' : 'Disabled'} on this device.{/if}{:else}Alerts you even when Skylight is closed. Needs background
					alerts.{/if}
			</Toggle>
			{#if pushOn}
				<div class="acts">
					<button class="btn" onclick={testPush} disabled={!!busy}
						>{busy === 'pushtest' ? 'Sending…' : 'Send a test notification'}</button
					>
				</div>
			{/if}
		{/if}

		{#if bgReady}
			<div class="phone">
				<p class="plabel">Notifications on your phone</p>
				{#if isIos}
					<p>
						Open Skylight in your browser, tap <em>Share</em> (or the menu button in Chrome), then
						<em>Add to Home Screen</em>. Open Skylight from the new icon, come back here and turn
						on push. Apple only allows web notifications for Home Screen web apps (iOS 16.4 or
						newer).
					</p>
				{:else if isAndroid}
					<p>
						It works right in Chrome. Turn on push above and allow notifications when asked.
						Installing Skylight from the browser menu is optional.
					</p>
				{:else}
					<p>Open this site on your phone to set up notifications.</p>
				{/if}
				<p class="faint">
					Skylight checks for new grades every 15 minutes and tells your phone the moment one
					posts, even with the browser closed.
				</p>
			</div>
		{/if}
	{/snippet}

	{#snippet desktopBody()}
		<Toggle
			label="Desktop notifications"
			checked={app.desktopAlerts}
			busy={deskBusy}
			disabled={!desktopSupported() || denied}
			onchange={toggleDesktop}
		>
			{#if !desktopSupported()}Not supported by this browser.{:else if denied}Blocked; allow
				notifications for this site in your browser settings.{:else}Shown when a check finds
				changes while this tab is in the background.{/if}
		</Toggle>
	{/snippet}

	{#snippet decoysBody()}
		<Toggle label="Use decoys" checked={app.decoys} onchange={toggleDecoys}>
			Incognito shows believable fake numbers instead of blurring your real ones, which looks a bit
			less nice but keeps your grades much more private.
		</Toggle>
	{/snippet}

	{#snippet whatsNewBody()}
		<Toggle label="Show what's new when I open Skylight" checked={app.whatsNew} onchange={toggleWhatsNew}>
			A short popup of the changes since your last visit.
		</Toggle>
	{/snippet}

	{#snippet helpBody()}
		<p class="muted fine">Walk through the main screens again, from grades to notifications.</p>
		<button class="btn" type="button" onclick={() => app.replayTutorial()}>Replay the tour</button>
	{/snippet}

	{#snippet feedbackBody()}
		<form
			class="form"
			onsubmit={(e) => {
				e.preventDefault();
				sendFeedback();
			}}
		>
			<label class="fb-field">
				<span class="fb-l">Category</span>
				<Select bind:value={fbCategory} options={fbCategoryOptions} disabled={fbBusy} label="Category" />
			</label>
			<label class="fb-field">
				<span class="fb-l">
					Message <em>{fbText.length}/{FEEDBACK_MAX_LENGTH}</em>
				</span>
				<textarea
					bind:value={fbText}
					rows="5"
					maxlength={FEEDBACK_MAX_LENGTH}
					required
					disabled={fbBusy}
					aria-describedby="fb-note"></textarea>
			</label>
			<p id="fb-note" class="faint fine fb-note">{fbNote}</p>
			{#if fbErr}<p class="fb-err" role="alert">{fbErr}</p>{/if}
			<button class="btn primary" type="submit" disabled={!fbCanSend}
				>{fbBusy ? 'Sending…' : 'Send feedback'}</button
			>
		</form>
	{/snippet}

	<!-- shared by the desktop pane and the phone drill-down, each branch is accordion settings closed by default -->
	{#snippet categoryContent(id: MenuId)}
		{#if id === 'skyward'}
			{@render setting('skyward', 'Skyward login', 'Your Skyward username and password', skywardBody)}
		{:else if id === 'login'}
			{#if app.account}
				{@render setting('username', 'Skylight username', `Signed in as ${app.account.username}`, usernameBody)}
			{/if}
			{@render setting('password', 'Skylight password', 'Change the password you sign in with', passwordBody)}
		{:else if id === 'storage'}
			{@render setting(
				'tier',
				'What Skylight stores',
				'Choose how your login is kept for background checks',
				storageBody
			)}
		{:else if id === 'delete'}
			{@render setting('delete', 'Delete everything', 'Permanently delete your account and its data', deleteBody, true)}
		{:else if id === 'theme'}
			{@render setting('appearance', 'Theme', 'Pick a color theme', themeBody)}
		{:else if id === 'avatar'}
			{@render setting('hideavatar', 'Hide profile picture', 'Show your initial instead of your photo, everywhere in the app', hideAvatarBody)}
		{:else if id === 'cursor'}
			{@render setting('cursor', 'Custom cursor', 'Use a custom mouse cursor', cursorBody)}
		{:else if id === 'defaultgpa'}
			{@render setting('defaultgpa', 'Home screen', 'Which GPA and grade lead on the phone home screen', defaultGpaBody)}
		{:else if id === 'privacy'}
			{@render setting('decoys', 'Use decoys', 'Fake numbers in incognito instead of blurred real ones', decoysBody)}
		{:else if id === 'push'}
			{@render setting('notifications', 'Push notifications', pushDesc, pushBody)}
			{@render setting(
				'desktop',
				'Desktop notifications',
				'Shown when a check finds changes in the background',
				desktopBody
			)}
		{:else if id === 'sync'}
			<!-- no remember toggle: guests always keep their last sync on the device, accounts keep it server-side -->
			{@render setting('whatsnew', "What's new", "Show what's changed when you open Skylight", whatsNewBody)}
		{:else}
			{@render setting('help', 'Replay the tour', 'Walk through the main screens again', helpBody)}
			{@render setting('feedback', 'Send feedback', 'A bug, an idea, or anything else', feedbackBody)}
		{/if}
	{/snippet}


	<!-- plain menu list that opens into a subpage at every width -->
	<div class="mstage">
		{#if urlMenu === null}
			<div
				class="mlist"
				in:listIn
				out:listOut
			>
				<div class="mprofile">
					<Avatar photo={profile?.photo ?? null} name={fname} size={46} />
					<div class="mpwho">
						<div class="mpname">{fname || 'You'}</div>
						<div class="muted mpline">
							{#if app.account}{app.account.username} · {tierNames[app.account.tier]}{:else}Guest mode{/if}
						</div>
					</div>
					<button type="button" class="btn mpout" onclick={signOut}
						><span class="mpin"><Icon name="leave" size={15} /><span class="mpt">Sign out</span></span></button
					>
				</div>
				{#each mgroups as g (g.label)}
					<div class="mgroup">
						<p class="mglabel">{g.label}</p>
						<div class="mrows">
							{#each g.items as m (m.id)}
								<button type="button" class="mcatrow" class:danger={m.id === 'delete'} onclick={() => openMenu(m.id)}>
									<span class="mcaticon"><Icon name={CATEGORY_ICON[m.id]} size={18} /></span>
									<span class="mcattext">
										<span class="mcatlabel">{m.label}</span>
										<span class="faint mcatdesc">{CATEGORY_DESC[m.id]}</span>
									</span>
									<span class="mchev"><Icon name="back" size={16} /></span>
								</button>
							{/each}
						</div>
					</div>
				{/each}
			</div>
		{:else}
			{#key urlMenu}
				<div
					class="msub"
					in:subIn
					out:subOut
				>
					<!-- the phone header carries the name and the back arrow -->
					{#if !narrow}
						<button type="button" class="mback" aria-label="Back to settings" onclick={closeMenu}>
							<Icon name="back" size={16} />
							<span>{menus.find((m) => m.id === urlMenu)?.label}</span>
						</button>
					{/if}
					<div class="mcolumn stagger">
						{@render categoryContent(urlMenu)}
					</div>
				</div>
			{/key}
		{/if}
	</div>

	{#if urlMenu === null}<p class="ver faint" in:fade={{ duration: handoffMs(220), delay: handoffMs(120) }}>Skylight v{version} · Copyright 2026 henxdl</p>{/if}
	</div>

	{#if needBgOpen}
		<div class="popup-backdrop" aria-hidden="true"></div>
		<div class="modal-wrap">
			<div
				class="tier-modal popup-surface"
				role="dialog"
				aria-modal="true"
				aria-labelledby="bg-modal-title"
				bind:this={needBgEl}
			>
				<h3 id="bg-modal-title">You need background alerts to continue</h3>
				<p class="muted fine">
					Push notifications are sent by the background check, which runs while Skylight is closed.
					{#if !app.account}That needs an account.
					{:else if !app.features.backgroundSync}This server doesn't have background alerts
						enabled.
					{:else}Switching storage to Background alerts gives the server a second key to do that.{/if}
				</p>
				<div class="acts">
					<button class="btn" type="button" onclick={() => (needBgOpen = false)}>Not now</button>
					{#if !app.account}
						<a class="btn primary" href="/app/signup">Create an account</a>
					{:else if app.features.backgroundSync}
						<button class="btn primary" type="button" onclick={startBg}
							>Turn on background alerts</button
						>
					{/if}
				</div>
			</div>
		</div>
	{/if}

	{#if tierModalOpen && pendingTier}
		<div class="popup-backdrop" aria-hidden="true"></div>
		<div class="modal-wrap">
			<div
				class="tier-modal popup-surface"
				role="dialog"
				aria-modal="true"
				aria-labelledby="tier-modal-title"
				bind:this={tierModalEl}
			>
				<h3 id="tier-modal-title">Confirm the switch</h3>
				<p class="muted fine">
					Switching to <strong>{tierNames[pendingTier]}</strong> needs your Skylight password.
				</p>
				<form
					class="form"
					onsubmit={(e) => {
						e.preventDefault();
						confirmTierChange();
					}}
				>
					<Field
						label="Skylight password"
						type="password"
						bind:value={tierPw}
						autocomplete="current-password"
						disabled={busy === 'tier'}
					/>
					{#if tierErr}<p class="err" role="alert">{tierErr}</p>{/if}
					<div class="acts">
						<button class="btn" type="button" onclick={closeTierModal} disabled={busy === 'tier'}
							>Cancel</button
						>
						<button class="btn primary" type="submit" disabled={busy === 'tier' || !tierPw}
							>{busy === 'tier' ? 'Updating…' : 'Update'}</button
						>
					</div>
				</form>
			</div>
		</div>
	{/if}

	<i class="fade bottom pgfade" class:on={pageOverflowing} bind:this={fadeBottom} aria-hidden="true"></i>
</div>

<style>
	/* frozen while the page scrolls, same as gpa's .gpahead, padding/margin pair keeps the resting height */
	.head {
		position: sticky;
		/* resting spot (6px main padding + 16px shell - 8px pull-up) so it sticks without moving, shadow paints the strip above */
		top: 14px;
		box-shadow: 0 -14px 0 var(--bg);
		z-index: 5;
		display: flex;
		flex-direction: column;
		gap: 2px;
		background: var(--bg);
		padding: 8px 0;
		margin: -8px 0 0;
	}
	/* a peek renders inside a fixed overflow:hidden panel, where sticky would shove the header down by its top offset */
	.head.peek {
		position: relative;
		top: auto;
		box-shadow: none;
		margin-top: 0; /* the pull-up only works when it collapses through a parent, the panel is its own block */
	}
	.fade {
		pointer-events: none;
		opacity: 0;
		animation: none; /* motion.css's global .fade keyframe would pin opacity at 1 */
		transition: opacity 0.2s ease;
	}
	.fade.on {
		opacity: 1;
	}
	.fade.top {
		position: absolute;
		left: 0;
		right: 0;
		top: 100%;
		height: 28px;
		background: linear-gradient(to bottom, var(--bg), transparent);
	}
	/* fixed, not sticky, the whole page scrolls under it, sits flush on the phone's 68px bottom nav */
	.fade.bottom {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		height: 36px;
		z-index: 15;
		background: linear-gradient(to bottom, transparent, var(--bg));
	}
	@media (max-width: 760px) {
		.fade.bottom {
			bottom: 68px;
		}
	}
	/* nothing above the header's bottom edge shows through it once it's clear, and the bottom fade is 36px */
	.sbody { --fd-c: transparent; --fd-bh: 36px; }
	.ver {
		margin: 28px 0 0;
		text-align: center;
		font-size: 0.8rem;
	}
	.head p {
		margin: 0;
		font-size: 0.9rem;
	}

	@media (min-width: 540px) {
		.opts {
			flex-direction: row;
		}
		.opt {
			flex: 1 1 0;
		}
	}

	.fine {
		font-size: 0.82rem;
		line-height: 1.5;
	}

	.acts {
		display: flex;
		gap: 8px;
		margin-top: 10px;
		flex-wrap: wrap;
	}
	.form {
		display: flex;
		flex-direction: column;
		gap: 10px;
		align-items: stretch;
	}
	.form .btn {
		align-self: flex-start;
	}
	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
		gap: 10px;
	}
	@media (max-width: 640px) {
		.pair {
			grid-template-columns: 1fr;
		}
	}

	.banner {
		margin: 14px 0 0;
		padding: 11px 15px;
		border-radius: 12px;
		background: var(--surface-2);
		border: 1px solid var(--border);
	}
	.banner.err {
		color: var(--bad);
		border-color: color-mix(in srgb, var(--bad) 40%, var(--border));
	}

	.opts {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.opt {
		display: flex;
		align-items: flex-start;
		gap: 11px;
		width: 100%;
		padding: 12px 14px;
		border: 1px solid var(--border);
		border-radius: 12px;
		background: var(--surface);
		font: inherit;
		color: inherit;
		text-align: left;
		cursor: pointer;
		transition:
			border-color 0.2s ease,
			background-color 0.2s ease,
			box-shadow 0.2s ease;
	}
	.opt:hover:not(:disabled) {
		border-color: var(--text-3);
	}
	.opt.sel {
		border-color: var(--accent);
		background: color-mix(in srgb, var(--accent) 8%, var(--surface-2));
		box-shadow: inset 0 0 0 1px var(--accent);
	}
	.opt.dim,
	.opt:disabled {
		opacity: 0.6;
		cursor: default;
	}
	.opt-t {
		display: flex;
		flex-direction: column;
		gap: 3px;
		min-width: 0;
	}
	.opt-t strong {
		display: flex;
		align-items: center;
		font-weight: 500;
		font-size: 0.92rem;
	}
	.badge {
		font-style: normal;
		font-size: 0.66rem;
		font-weight: 600;
		letter-spacing: 0.03em;
		text-transform: uppercase;
		margin-left: 8px;
		padding: 2px 7px;
		border-radius: 999px;
		background: color-mix(in srgb, var(--accent) 18%, transparent);
		color: var(--accent);
	}
	.opt-t em {
		font-style: normal;
		font-size: 0.78rem;
		margin-left: 6px;
	}
	.opt-t small {
		color: var(--text-3);
		font-size: 0.8rem;
		line-height: 1.45;
	}
	.trust-note {
		border: 1px solid color-mix(in srgb, var(--warn) 45%, var(--border));
		background: color-mix(in srgb, var(--warn) 9%, transparent);
		border-radius: 12px;
		padding: 10px 14px;
		font-size: 0.8rem;
		line-height: 1.5;
		color: var(--text-2);
	}
	.trust-note strong {
		color: var(--text);
	}

	/* one accordion row per setting, the body only mounts while open so a subpage never shows every control */
	.setting {
		border: 1px solid var(--border);
		border-radius: 12px;
		background: var(--surface);
		overflow: hidden;
	}
	.setting.danger {
		border-color: color-mix(in srgb, var(--bad) 35%, var(--border));
	}
	.setting.danger .slabel {
		color: var(--bad);
	}
	.shead {
		padding: 13px 14px 0;
	}
	.stext {
		flex: 1 1 auto;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 1px;
	}
	.slabel {
		font-size: 0.9375rem;
		font-weight: 600;
	}
	.sdesc {
		font-size: 0.78rem;
	}
	.sbody {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 10px 14px 16px;
	}
	.sbody p {
		margin: 0;
	}

	.fb-field {
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: 0.82rem;
		color: var(--text-2);
	}
	.fb-field em {
		font-style: normal;
		color: var(--text-3);
		margin-left: 6px;
	}
	.pick-field :global(.dd) {
		max-width: 260px;
	}
	.fb-field textarea {
		width: 100%;
		padding: 10px 12px;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: inherit;
		font: inherit;
		font-size: 1rem;
		resize: vertical;
	}
	.fb-note {
		margin: -4px 0 0;
	}
	.fb-err {
		margin: 0;
		color: var(--bad);
		font-size: 0.85rem;
	}

	.phone {
		margin-top: -2px;
		padding-top: 10px;
		border-top: 1px solid var(--border);
		font-size: 0.84rem;
		line-height: 1.5;
		color: var(--text-2);
	}
	.phone .plabel {
		margin: 0;
		color: var(--text);
		font-weight: 500;
	}
	.phone p {
		margin: 8px 0 0;
	}
	.phone em {
		font-style: normal;
		color: var(--text);
	}

	.dform {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.dform .btn {
		align-self: flex-start;
	}
	.btn.del {
		color: var(--bad);
		border-color: color-mix(in srgb, var(--bad) 40%, var(--border));
	}
	.btn.del:hover:not(:disabled) {
		background: var(--bad);
		color: var(--accent-text);
		border-color: var(--bad);
	}
	/* surface/border/radius/shadow come from .popup-surface/.popup-backdrop, this is just layout */
	.modal-wrap {
		position: fixed;
		inset: 0;
		z-index: 40;
		display: grid;
		place-items: center;
		padding: 24px;
	}
	.tier-modal {
		width: min(420px, 100%);
		padding: 20px 22px;
	}
	.tier-modal h3 {
		margin: 0 0 6px;
		font-size: 1.05rem;
	}
	.tier-modal .form {
		margin-top: 12px;
	}
	.tier-modal .err {
		margin: 0;
		color: var(--bad);
		font-size: 0.85rem;
	}

	.htitle {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.hname {
		display: grid;
		min-width: 0;
	}
	.hname h1 {
		grid-area: 1 / 1;
	}
	button.back {
		padding: 0;
		background: none;
		border: 0;
		cursor: pointer;
	}
	.back {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		margin-left: -6px;
		color: var(--text-2);
		flex: none;
	}
	.mprofile {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 10px 0 2px;
	}
	.mpwho {
		flex: 1 1 auto;
		min-width: 0;
	}
	/* compact so it stays on the profile row at phone width */
	.mpout {
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 6px 12px;
		font-size: 0.82rem;
		color: var(--bad);
		/* plain text, the btn border and fill are dropped */
		border: 0;
		background: none;
	}
	/* text nudges right and a red underline draws in from the left, no fill */
	.mpin { display: inline-flex; align-items: center; gap: 6px; transition: transform 0.2s ease; }
	.mpt { position: relative; }
	.mpt::after {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		bottom: -3px;
		height: 1.5px;
		border-radius: 999px;
		background: var(--bad);
		transform: scaleX(0);
		transform-origin: 0 50%;
		transition: transform 0.22s cubic-bezier(0.25, 1, 0.5, 1);
	}
	.mpout:hover:not(:disabled) .mpin,
	.mpout:focus-visible .mpin {
		transform: translateX(3px);
	}
	.mpout:hover:not(:disabled) .mpt::after,
	.mpout:focus-visible .mpt::after {
		transform: scaleX(1);
	}
	.mpout:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	/* underline still shows, it just doesn't move */
	@media (prefers-reduced-motion: reduce) {
		.mpin,
		.mpt::after {
			transition: none;
		}
		.mpout:hover:not(:disabled) .mpin,
		.mpout:focus-visible .mpin {
			transform: none;
		}
	}
	.mcatrow.danger .mcatlabel,
	.mcatrow.danger .mcaticon {
		color: var(--bad);
	}
	.mpname {
		font-size: 0.9375rem;
		font-weight: 600;
	}
	.mpline {
		font-size: 0.75rem;
		margin-top: 1px;
	}
	/* both pages share one grid cell so they can slide past each other, capped and centered past phone width */
	.mstage {
		/* content starts below the header's fade so the first label isn't faded at scroll 0 */
		padding-top: 24px;
		/* containing block for the page that's leaving, see lift() */
		position: relative;
		display: grid;
		overflow-x: clip;
		max-width: 620px;
		margin: 0 auto;
	}
	.mstage > * {
		grid-area: 1 / 1;
		min-width: 0;
	}
	/* scales from the top edge, a tall list scaling about its middle visibly moved the rows in view */
	.mlist, .msub { transform-origin: 50% 0; }
	/* the menu always paints over the list, whichever one is arriving */
	.msub { position: relative; z-index: 1; }
	.mlist {
		display: flex;
		flex-direction: column;
		gap: 18px;
	}
	.mgroup {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.mglabel {
		margin: 0;
		padding: 0 4px;
		color: var(--text-3);
		font-size: 0.75rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}
	.mrows {
		overflow: hidden;
		border: 1px solid var(--border);
		border-radius: 12px;
		background: var(--surface);
	}
	.mcatrow {
		display: flex;
		align-items: center;
		gap: 12px;
		width: 100%;
		padding: 12px 14px;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
		transition: background-color 0.2s ease;
	}
	.mcatrow + .mcatrow {
		border-top: 1px solid var(--border);
	}
	.mcatrow:hover,
	.mcatrow:active {
		background: var(--surface-2);
	}
	.mcatrow:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.mchev {
		display: flex;
		flex: none;
		color: var(--text-3);
		transform: rotate(180deg);
	}
	.mcaticon {
		width: 34px;
		height: 34px;
		border-radius: 9px;
		flex: none;
		display: grid;
		place-items: center;
		background: var(--surface-2);
		color: var(--text-2);
	}
	.mcattext {
		flex: 1 1 auto;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 1px;
	}
	.mcatlabel {
		font-size: 0.9375rem;
		font-weight: 600;
	}
	.mcatdesc {
		font-size: 0.76rem;
	}
	.mback {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-bottom: 14px;
		padding: 4px 0;
		background: none;
		border: 0;
		color: var(--text-2);
		font: inherit;
		font-size: 0.9rem;
		font-weight: 600;
		cursor: pointer;
	}
	.mback:hover {
		color: var(--text);
	}
	.mback:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 3px;
		border-radius: 4px;
	}
	.avprev { display: flex; align-items: center; gap: 12px; }
	.avbox {
		display: grid;
		place-items: center;
		width: 46px;
		height: 46px;
		flex: none;
		border-radius: 50%;
		overflow: hidden;
		background: var(--accent);
		color: var(--accent-text);
		font-size: 19px;
		line-height: 1;
		box-shadow: 0 0 0 2px var(--surface), 0 0 0 3px var(--border);
	}
	.avbox > * { grid-area: 1 / 1; }
	/* school photos run tall, crop from the top like Avatar does */
	.avbox img { width: 100%; height: 100%; object-fit: cover; object-position: center top; }
	.avbox b { font-weight: 700; transform: translateY(0.04em); user-select: none; }
	.avtxt { display: grid; font-size: 0.85rem; }
	.avtxt > * { grid-area: 1 / 1; }
	.mcolumn {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	@media (max-width: 760px) {
		.head {
			gap: 4px;
			padding: 4px 0 14px;
			margin: -4px 0 0;
		}
		.htitle h1 {
			font-size: 1.3rem;
		}
	}
</style>
