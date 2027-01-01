<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { version } from '../../../../package.json';
	import type { Snippet } from 'svelte';
	import { untrack } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { FEEDBACK_CATEGORIES, FEEDBACK_MAX_LENGTH, NEW_GPA_FROM_CLASS, isGpaRules, loginName, type NotifyKind } from '@skylight/core';
	import Avatar from '$lib/components/Avatar.svelte';
	import Field from '$lib/components/Field.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import PushDevices from '$lib/components/PushDevices.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import ThemePicker from '$lib/components/ThemePicker.svelte';
	import Select from '$lib/components/Select.svelte';
	import Toggle from '$lib/components/Toggle.svelte';
	import { DEFAULT_GPAS, type DefaultGpa } from '$lib/defaultGpa';
	import { prettyCourse } from '$lib/derive';
	import { dopamine } from '$lib/dopamine.svelte';
	import { bezier } from '$lib/marketing/phonePose';
	import { MOTION_PREFS, motionPref, ms, reducedMotion, setMotionPref, type MotionPref } from '$lib/motion';
	import { handoff, handoffMs, isPeek, listScroll, peekList } from '$lib/peek';
	import { PHONE_GRADES, type PhoneGrade } from '$lib/phoneGrade';
	import { desktopSupported } from '$lib/notify';
	import { detectPlatform, isInstalled } from '$lib/install';
	import { layer } from '$lib/layers';
	import { needsHomeScreen, pushSupported } from '$lib/push';
	import { gotoApp } from '$lib/navigate';
	import { holdFarewell } from '$lib/farewell';
	import { app, apiCall, type Account } from '$lib/state.svelte';
	import { incogWave } from '$lib/sheetGesture.svelte';
	import { showToast } from '$lib/toast.svelte';

	// a peek is the list shown under the page being swiped away, so it ignores the url and skips every side effect
	const peek = isPeek();
	const forceList = peekList();
	// where the live list was scrolled when its submenu opened, read once since the peek only lives for one swipe
	const peekY = forceList ? listScroll.y : 0;

	// phone-only profile row, we have no school or grade level so it's name, photo and account line
	const profile = $derived(app.snapshot?.profile ?? null);
	const fname = $derived(profile ? `${profile.firstName} ${profile.lastName}`.trim() : '');
	// the avatar preview mirrors Avatar's rule, no <img> at all while hidden so the photo isn't fetched
	const avPhoto = $derived(profile?.photo && !app.hideAvatar ? profile.photo : null);

	let denied = $state(false);
	const mobileOs =
		typeof navigator !== 'undefined' &&
		['iphone', 'ipad', 'android'].includes(detectPlatform({ ua: navigator.userAgent, touch: navigator.maxTouchPoints }).os);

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
		| 'logins'
		| 'storage'
		| 'delete'
		| 'appearance'
		| 'privacy'
		| 'hidden'
		| 'push'
		| 'sync'
		| 'help';
	const allMenus = $derived<{ id: MenuId; label: string }[]>(
		app.account
			? [
					{ id: 'logins', label: 'Logins' },
					{ id: 'storage', label: 'Storage' },
					{ id: 'delete', label: 'Delete account' },
					{ id: 'appearance', label: 'Appearance' },
					{ id: 'privacy', label: 'Privacy' },
					{ id: 'hidden', label: 'Hidden classes' },
					{ id: 'push', label: 'Notifications' },
					{ id: 'sync', label: 'Sync' },
					{ id: 'help', label: 'Help' }
				]
			: [
					{ id: 'appearance', label: 'Appearance' },
					{ id: 'privacy', label: 'Privacy' },
					{ id: 'hidden', label: 'Hidden classes' },
					{ id: 'push', label: 'Notifications' },
					{ id: 'sync', label: 'Sync' },
					{ id: 'help', label: 'Help' }
				]
	);
	// stays while open so restoring the last class doesn't pull the page out from under you
	const menus = $derived(
		allMenus.filter((m) => m.id !== 'hidden' || app.hiddenCourses.length > 0 || urlMenu === 'hidden')
	);
	// menus that were merged, so old ?s= links still land on the one holding that setting
	const OLD_MENU: Record<string, MenuId> = {
		skyward: 'logins',
		login: 'logins',
		theme: 'appearance',
		defaultgpa: 'appearance',
		cursor: 'appearance',
		avatar: 'privacy',
		stopbg: 'push'
	};
	// which menu holds each setting, so links like /app/settings#password open the right one
	const SECTION_MENU: Record<string, MenuId> = {
		skyward: 'logins',
		username: 'logins',
		password: 'logins',
		locallogin: 'storage',
		nostore: 'storage',
		stopbg: 'push',
		delete: 'delete',
		appearance: 'appearance',
		motion: 'appearance',
		hideavatar: 'privacy',
		hidegpa: 'privacy',
		cursor: 'appearance',
		defaultgpa: 'appearance',
		gparules: 'appearance',
		notifications: 'push',
		desktop: 'push',
		decoys: 'privacy',
		whatsnew: 'sync',
		whatif: 'sync',
		help: 'help',
		install: 'help',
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
	let drop = 0;
	$effect(() => {
		if (peek) return;
		const dop = dopamine.on;
		const check = () => {
			const doc = document.documentElement;
			scrolledPastTop = window.scrollY > 16;
			const atBottom = window.scrollY + window.innerHeight >= doc.scrollHeight - 1;
			pageOverflowing = doc.scrollHeight > window.innerHeight + 1 && !atBottom;
			if (!fadeBottom) return;
			// sticky can't reach the viewport bottom on a short page, it would fade out mid screen
			const fb = fadeBottom.getBoundingClientRect().bottom - drop;
			const short = doc.scrollHeight <= window.innerHeight + 1;
			drop = short ? Math.max(0, window.innerHeight - parseFloat(getComputedStyle(fadeBottom).bottom) - fb) : 0;
			if (drop) fadeBottom.style.translate = `0 ${drop}px`;
			else fadeBottom.style.removeProperty('translate');
			// dopamine mode masks the content against the viewport, the hidden overlays still mark where its edges are
			if (!dop || !bodyEl || !fadeTop) return;
			const y = bodyEl.getBoundingClientRect().top;
			bodyEl.style.setProperty('--fd-a', `${fadeTop.getBoundingClientRect().top - y}px`);
			bodyEl.style.setProperty('--fd-z', `${fb + drop - y}px`);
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
	// a peek can't scroll, so the cue comes from where its shifted list ends
	$effect(() => {
		if (!peek || !bodyEl || !fadeBottom) return;
		const fs = getComputedStyle(fadeBottom);
		const end = bodyEl.getBoundingClientRect().bottom + parseFloat(fs.marginTop) + fadeBottom.offsetHeight;
		pageOverflowing = end > window.innerHeight - parseFloat(fs.bottom) + 1;
	});

	// the open menu lives in the url (?s=push) so back and links work, null means the phone list
	const urlMenu = $derived.by(() => {
		if (forceList) return null;
		const s = page.url.searchParams.get('s');
		const id = s !== null ? (OLD_MENU[s] ?? s) : SECTION_MENU[page.url.hash.slice(1)];
		return allMenus.find((m) => m.id === id)?.id ?? null;
	});
	const mlabel = $derived(urlMenu !== null ? (menus.find((m) => m.id === urlMenu)?.label ?? 'Settings') : 'Settings');
	// the phone header names the open menu, desktop keeps the plain title and puts the way back in the column
	const htitle = $derived(narrow ? mlabel : 'Settings');
	const PUSH = bezier(0.32, 0.72, 0, 1); // fast off the mark, long soft settle
	const SPRING = bezier(0.25, 1.15, 0.45, 1); // a hair of overshoot, same feel as the nav indicator
	const CARD_IN = 320;
	const CARD_OUT = 240;
	const MSTAGE_PAD = 24;
	const off = { duration: 0 };
	const still = (): boolean => handoff.on || app.tutorialOpen || reducedMotion();
	// overshoot pushes t past 1, opacity just clamps
	const rise = (t: number) => Math.min(1, t * 1.4);
	let wipe = $state<{ list: boolean } | null>(null);
	const wipeTo = (u: number) => {
		if (!wipe || !fadeTop) return;
		fadeTop.style.clipPath = wipe.list ? `inset(0 ${100 - u * 100}% 0 0)` : `inset(0 0 0 ${u * 100}%)`;
	};
	function wipeEnd() {
		if (!wipe) return;
		wipe = null;
		requestAnimationFrame(() => {
			if (wipe || !fadeTop) return;
			fadeTop.style.removeProperty('clip-path');
			void fadeTop.offsetWidth;
			fadeTop.style.removeProperty('transition');
		});
	}
	const clamp01 = (u: number): number => Math.max(0, Math.min(1, u));
	// clip-path keeps only the leading edge's shadow, the solid one fills the gap the overshoot opens on the right
	function card(_node: Element, { out = false }: { out?: boolean } = {}) {
		if (still()) return off;
		return {
			duration: ms(out ? CARD_OUT : CARD_IN),
			easing: out ? PUSH : SPRING,
			css: (_t: number, u: number) => {
				const k = Math.min(1, clamp01(u) * 5);
				return `transform: translateX(${u * 100}%); background: var(--bg); min-height: var(--room); border-radius: ${16 * k}px 0 0 ${16 * k}px; box-shadow: var(--shadow-popup), 40px 0 0 var(--bg); clip-path: inset(0 -40px 0 -${48 * k}px)`;
			},
			tick: (_t: number, u: number) => wipeTo(clamp01(u))
		};
	}
	function cover(_node: Element, { out = false }: { out?: boolean } = {}) {
		if (still()) return off;
		return {
			duration: ms(out ? CARD_IN : CARD_OUT),
			easing: out ? SPRING : PUSH,
			css: (t: number) => {
				const c = 1 - clamp01(t);
				return `opacity: ${1 - c * 0.4}; transform: scale(${1 - c * 0.02}); transform-origin: 50% 0`;
			}
		};
	}
	// the panel opens its own height, slide() would skip the parent flex gap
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
	// a menu taller or shorter than the list toggles the page scrollbar, which nudged the centred column a few px sideways
	$effect(() => {
		if (peek) return;
		const root = document.documentElement;
		root.style.scrollbarGutter = 'stable';
		return () => root.style.removeProperty('scrollbar-gutter');
	});
	// switching menus doesn't remount, so the old scroll offset would leave the new menu's top under the fade
	// coming back to the list puts it where it was, the swipe-back peek already showed it there
	let shown: MenuId | null | undefined;
	let stage = $state<HTMLDivElement | null>(null);
	let backEl = $state<HTMLElement | null>(null);
	let refocus: MenuId | 'menu' | null = null;
	let y0 = 0;
	// a short submenu clamps scrollY on layout, so read it before the dom updates
	$effect.pre(() => {
		if (peek) return;
		void urlMenu;
		y0 = window.scrollY;
	});
	$effect(() => {
		if (peek) return;
		const m = urlMenu;
		untrack(() => {
			const was = shown;
			shown = m;
			window.scrollTo(0, was != null && m === null ? listScroll.y : 0);
			const y1 = window.scrollY;
			scrolledPastTop = y1 > 16;
			const flip = was !== undefined && (was === null) !== (m === null);
			if (flip) refocus = was ?? 'menu';
			const list = m === null ? y1 > 16 : y0 > 16;
			const sub = m === null && y0 > 16;
			if (flip && !still() && list !== sub && fadeTop) {
				wipe = { list };
				fadeTop.style.transition = 'none';
				// svelte only ticks intros up front, an outro would paint the fade unclipped first
				wipeTo(m === null ? 0 : 1);
			} else wipeEnd();
			if (!stage) return;
			const top = stage.getBoundingClientRect().top + y1 - y0 + MSTAGE_PAD;
			stage.style.setProperty('--shift', `${y1 - y0}px`);
			stage.style.setProperty('--room', `${Math.ceil(window.innerHeight - top)}px`);
		});
	});
	// the router resets focus on popstate after the page updates
	afterNavigate(() => {
		const to = refocus;
		refocus = null;
		if (peek || !to || app.tutorialOpen) return;
		const el = to === 'menu' ? backEl : stage?.querySelector<HTMLElement>(`[data-menu="${to}"]`);
		el?.focus({ preventScroll: true });
	});
	// a fresh page has no list scroll to return to, and a stale one must not shift the next peek (admin's back swipe peeks the list too)
	$effect(() => {
		if (peek) return;
		listScroll.y = 0;
		return () => (listScroll.y = 0);
	});
	// only a menu we pushed can be popped, one opened by a link or reload has nothing to go back to
	let pushed = false;
	function openMenu(id: MenuId) {
		listScroll.y = window.scrollY;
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

	const subOpen = $derived(urlMenu !== null);
	$effect(() => {
		if (!peek && subOpen && !app.tutorialOpen) return layer(closeMenu);
	});

	// the tour highlights the push row, which only exists once its subpage is open
	$effect(() => {
		if (peek || !app.tutorialOpen || untrack(() => urlMenu)) return;
		goto('?s=push', { replaceState: true, noScroll: true, keepFocus: true });
	});

	const CATEGORY_ICON: Record<MenuId, 'lock' | 'shield' | 'x' | 'sun' | 'bell' | 'refresh' | 'eye' | 'info'> = {
		logins: 'lock',
		storage: 'shield',
		delete: 'x',
		appearance: 'sun',
		privacy: 'eye',
		hidden: 'eye',
		push: 'bell',
		sync: 'refresh',
		help: 'info'
	};
	const CATEGORY_DESC: Record<MenuId, string> = {
		logins: 'Skyward and Skylight usernames and passwords',
		storage: 'Where your Skyward login and grades are kept',
		delete: 'Permanently delete your account',
		appearance: 'Theme, animations and the phone home screen',
		privacy: 'Incognito, your profile picture and hiding your GPA',
		hidden: 'Classes you removed from Skylight',
		push: 'Phone, browser and desktop alerts',
		sync: "Remember your last sync, and what's new",
		help: 'Install the app, replay the tour, or send feedback'
	};
	const GROUPS: ReadonlyArray<{ label: string; ids: readonly MenuId[] }> = [
		{ label: 'Account', ids: ['logins', 'storage'] },
		{ label: 'Appearance', ids: ['appearance', 'privacy', 'hidden'] },
		{ label: 'Alerts', ids: ['push', 'sync'] },
		{ label: 'Support', ids: ['help'] },
		{ label: 'Danger zone', ids: ['delete'] }
	];
	const mgroups = $derived(
		GROUPS.map((g) => ({ label: g.label, items: menus.filter((m) => g.ids.includes(m.id)) })).filter(
			(g) => g.items.length
		)
	);
	let curPw = $state('');
	let oldPw = $state('');
	let newPw = $state('');
	let newUser = $state('');
	let userPw = $state('');
	let skyUser = $state('');
	let skyPw = $state('');
	let delPw = $state('');
	const PISD = /@mypisd\.net\s*$/i;

	$effect(() => {
		if (PISD.test(skyUser)) skyUser = loginName(skyUser);
	});


	// ceiling on every action, a hung step would leave busy set and make act() ignore later clicks
	async function act(name: string, fn: () => Promise<string | void>) {
		if (busy) return;
		busy = name;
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
			oldPw = newPw = skyPw = delPw = curPw = userPw = '';
			if (text) showToast(text);
		} catch (e) {
			showToast(e instanceof Error ? e.message : 'Something went wrong.', 'error');
		} finally {
			busy = '';
		}
	}

	// toggles save the moment they flip, so say so, otherwise nobody can tell it took
	const toggleDecoys = (on: boolean) => {
		app.setDecoys(on);
		showToast('Saved.');
	};
	const toggleHideGpa = (on: boolean) => {
		app.toggleHideGpa(on);
		showToast('Saved.');
	};
	const toggleWhatsNew = (on: boolean) => {
		app.setWhatsNew(on);
		showToast('Saved.');
	};
	const toggleWhatIfSave = (on: boolean) => {
		app.setWhatIfSave(on);
		showToast('Saved.');
	};
	const notifyKinds: ReadonlyArray<{ id: NotifyKind; label: string }> = [
		{ id: 'grade', label: 'New grades' },
		{ id: 'missing', label: 'Missing assignments' },
		{ id: 'attendance', label: 'Attendance' },
		{ id: 'message', label: 'Inbox messages' }
	];
	const toggleNotify = (id: NotifyKind, on: boolean) => {
		app.setNotify(id, on);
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
			await app.changeUsername(newUser.trim(), userPw);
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

	const noAnim = () => ({ duration: 0 });

	let localOpen = $state(false);
	let localEl = $state<HTMLDivElement | null>(null);
	let localTo = $state(true);
	let localUser = $state('');
	let localPw = $state('');

	$effect(() => {
		if (PISD.test(localUser)) localUser = loginName(localUser);
	});

	function openLocal(on: boolean) {
		localTo = on;
		localUser = on ? '' : (app.inboxAuth().creds?.username ?? '');
		localPw = '';
		localOpen = true;
	}

	function closeLocal() {
		if (busy === 'local') return;
		localOpen = false;
		localPw = '';
	}

	async function confirmLocal() {
		if (busy) return;
		busy = 'local';
		try {
			const username = loginName(localUser);
			const r = await apiCall<{ user: Account }>('POST', '/app/api/account/local-login', {
				on: localTo,
				username,
				password: localPw
			});
			app.setLocalLogin(r.user, localTo ? { username, password: localPw } : null);
			localOpen = false;
			localPw = '';
			showToast(localTo ? 'Your Skyward login now stays in this browser.' : 'Browser-only login is off.');
		} catch (e) {
			showToast(e instanceof Error ? e.message : 'Something went wrong.', 'error');
		} finally {
			busy = '';
		}
	}

	const deleteAccount = () =>
		act('del', async () => {
			const r = await apiCall<{ restore: string; until: number }>('POST', '/app/api/account/delete', { password: delPw });
			holdFarewell({ token: r.restore, until: r.until });
			// leave first, signing out here trips the layout's redirect to the login page
			await gotoApp(location.hostname, '/app/goodbye');
			app.account = null;
			app.signOut(true);
		});

	// device-only accounts keep the only copy in this browser, and signing out erases it
	const outLoss = $derived(
		app.account?.noStore && !app.demo
			? 'Signing out erases your grade history, activity and what-ifs from this browser. Nothing else keeps a copy.'
			: null
	);
	let outOpen = $state(false);
	let outOpener: HTMLElement | null = null;

	function askOut() {
		if (!outLoss) return void signOut();
		outOpener = document.activeElement as HTMLElement | null;
		outOpen = true;
	}

	function closeOut() {
		if (busy === 'out') return;
		outOpen = false;
		outOpener?.focus();
	}

	async function signOut() {
		if (busy) return;
		busy = 'out';
		try {
			if (app.account) await app.signOutAccount();
			else app.signOut(true);
			outOpen = false;
			await gotoApp(location.hostname, '/app/login');
		} finally {
			busy = '';
		}
	}

	// push is only delivered by the background job, so it needs the second storage tier
	const bgReady = $derived(app.account?.tier === 2 && app.features.backgroundSync);
	let needBgOpen = $state(false);
	let needBgEl = $state<HTMLDivElement | null>(null);
	let bgPw = $state('');
	let bgOpener: HTMLElement | null = null;
	let pushDev = $state<{ enable: () => Promise<void> } | null>(null);

	$effect(() => {
		if (!needBgOpen) return;
		const away = (e: PointerEvent) => {
			if (!incogWave() && !needBgEl?.contains(e.target as Node)) closeBg();
		};
		document.addEventListener('pointerdown', away, true);
		return () => document.removeEventListener('pointerdown', away, true);
	});

	function askBg() {
		bgOpener = document.activeElement as HTMLElement | null;
		bgPw = '';
		needBgOpen = true;
	}

	function closeBg() {
		if (busy === 'tier') return;
		needBgOpen = false;
		bgPw = '';
		bgOpener?.focus();
	}

	async function confirmBg() {
		if (busy) return;
		busy = 'tier';
		let ok = false;
		try {
			const r = await apiCall<{ user: Account }>('POST', '/app/api/account/tier', {
				password: bgPw,
				tier: 2
			});
			await app.adoptAccount(r.user);
			bgPw = '';
			ok = true;
		} catch (e) {
			showToast(e instanceof Error ? e.message : 'Something went wrong.', 'error');
		} finally {
			busy = '';
		}
		if (!ok) return;
		needBgOpen = false;
		bgOpener?.focus();
		await pushDev?.enable();
	}

	const NS_WAIT = 3;
	const NS_PHRASE = 'keep my grades on this device';
	let nsOpen = $state(false);
	let nsC1 = $state(false);
	let nsC2 = $state(false);
	let nsPhrase = $state('');
	let nsPw = $state('');
	let nsSure = $state(false);
	let nsLeft = $state(NS_WAIT);
	let nsEl = $state<HTMLDivElement | null>(null);
	let nsOpener: HTMLElement | null = null;
	const nsReady = $derived(nsC1 && nsC2 && nsPhrase.trim().toLowerCase() === NS_PHRASE && !!nsPw);

	function resetNs() {
		nsC1 = nsC2 = false;
		nsPhrase = nsPw = '';
	}

	function toggleNs() {
		nsOpen = !nsOpen;
		if (!nsOpen) resetNs();
	}

	function askNs() {
		if (!nsReady || busy) return;
		nsOpener = document.activeElement as HTMLElement | null;
		nsSure = true;
	}

	function closeNs() {
		if (busy === 'nostore') return;
		nsSure = false;
		nsOpener?.focus();
	}

	$effect(() => {
		if (!nsSure) return;
		nsLeft = NS_WAIT;
		const t = setInterval(() => {
			nsLeft -= 1;
			if (nsLeft <= 0) clearInterval(t);
		}, 1000);
		return () => clearInterval(t);
	});

	$effect(() => {
		if (!nsSure) return;
		const away = (e: PointerEvent) => {
			if (!incogWave() && !nsEl?.contains(e.target as Node)) closeNs();
		};
		document.addEventListener('pointerdown', away, true);
		return () => document.removeEventListener('pointerdown', away, true);
	});

	async function confirmNs() {
		if (busy || nsLeft > 0) return;
		busy = 'nostore';
		try {
			await app.setNoStore(true, nsPw);
			nsSure = false;
			nsOpen = false;
			resetNs();
			showToast('Your grades now stay in this browser only.');
		} catch (e) {
			nsSure = false;
			showToast(e instanceof Error ? e.message : 'Something went wrong.', 'error');
			nsOpener?.focus();
		} finally {
			busy = '';
		}
	}

	async function turnOffNs() {
		if (busy || !nsPw) return;
		busy = 'nostore';
		try {
			await app.setNoStore(false, nsPw);
			nsPw = '';
			showToast('Device-only grades are off.');
		} catch (e) {
			showToast(e instanceof Error ? e.message : 'Something went wrong.', 'error');
		} finally {
			busy = '';
		}
	}

	// one-line description for the collapsed push row
	const pushDesc = $derived(
		!app.features.pushPublicKey
			? 'Not set up on this server'
			: !pushSupported()
				? needsHomeScreen()
					? 'Needs Skylight added to your Home Screen'
					: "This browser can't receive push"
				: bgReady
					? 'Sent when a background check finds a new grade'
					: 'Turning on lets the server check for you'
	);

	type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];
	const feedbackLabels: Record<FeedbackCategory, string> = {
		bug: 'Bug',
		idea: 'Idea',
		other: 'Other'
	};
	const fbCategoryOptions = FEEDBACK_CATEGORIES.map((c) => ({ value: c, label: feedbackLabels[c] }));
	const gpaOptions = DEFAULT_GPAS.map((g) => ({ value: g.id, label: g.label }));
	let motion = $state<MotionPref>(motionPref());
	const phoneGradeOptions = PHONE_GRADES.map((g) => ({ value: g.id, label: g.label }));
	const gpaRulesOptions = $derived([
		{ value: 'auto', label: `Automatic (${app.detectedClassYear != null && app.detectedClassYear >= NEW_GPA_FROM_CLASS ? 'Post-2030' : 'Pre-2030'})` },
		{ value: 'pre-2030', label: 'Pre-2030' },
		{ value: 'post-2030', label: 'Post-2030' }
	]);
	let fbCategory = $state<FeedbackCategory>('idea');
	let fbText = $state('');
	let fbBusy = $state(false);
	const fbCanSend = $derived(fbText.trim().length > 0 && !fbBusy);
	const fbNote = 'Kept with your account.';

	$effect(() => {
		if (nsSure) return layer(closeNs);
	});
	$effect(() => {
		if (needBgOpen) return layer(closeBg);
	});
	$effect(() => {
		if (localOpen) return layer(closeLocal);
	});
	$effect(() => {
		if (outOpen) return layer(closeOut);
	});

	async function sendFeedback() {
		if (!fbCanSend) return;
		fbBusy = true;
		try {
			await apiCall('POST', '/app/api/feedback', {
				message: fbText,
				category: fbCategory
			});
			fbText = '';
			fbCategory = 'idea';
			showToast('Thanks, your feedback was sent.');
		} catch (e) {
			showToast(e instanceof Error ? e.message : 'Could not send feedback. Try again.', 'error');
		} finally {
			fbBusy = false;
		}
	}

</script>

<svelte:head><title>Settings · Skylight</title></svelte:head>

<div>
	<header class="head" class:peek>
		<div class="htitle">
			<!-- in the frozen header, not the sliding card, so the way back never moves -->
			{#if narrow}
				{#if urlMenu !== null}
					<button type="button" class="back" aria-label="Back to settings" onclick={closeMenu} bind:this={backEl}>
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
						<!-- the arrow beside it is the focusable back control, this is just a bigger target for the pointer -->
						{#if narrow && urlMenu !== null}<button type="button" class="htback" tabindex="-1" onclick={closeMenu}>{htitle}</button>{:else}{htitle}{/if}
					</h1>
				{/key}
			</div>
		</div>
		<!-- the phone header is just the back arrow and the title, the profile row in the list has the account line -->
		{#if !narrow}
			{#if app.account}<p class="muted">{app.account.username}</p>{/if}
		{/if}
		<!-- fades the page's own content as it scrolls up underneath the frozen header -->
		<i class="fade top pgfade" class:on={scrolledPastTop || peekY > 16 || !!wipe} bind:this={fadeTop} aria-hidden="true"></i>
	</header>

	<!-- the page scrolls the window, so dopamine mode masks this from the measured fade edges, modals stay outside it -->
	<!-- a peek can't scroll, so it shifts the list up by the live list's scroll instead -->
	<div
		class="swrap"
		class:edges={!peek}
		class:fdt={scrolledPastTop}
		class:fdb={pageOverflowing}
		style:transform={peekY ? `translateY(${-peekY}px)` : undefined}
		bind:this={bodyEl}
	>

	<!-- id is each row's stable id (tour and #hash links) -->
	{#snippet dev(local: boolean)}
		{#if local && app.account}<span class="sdev">This device only</span>{/if}
	{/snippet}

	{#snippet setting(id: string, label: string, desc: string, body: Snippet, danger = false, local = false)}
		<div class="setting" class:danger {id}>
			<span class="stext">
				<span class="slabel">{label}</span>
				<span class="sdesc">{desc}</span>
				{@render dev(local)}
			</span>
			<div class="sbody">
				{@render body()}
			</div>
		</div>
	{/snippet}

	{#snippet action(id: string, label: string, desc: string, btn: string, onclick: () => void)}
		<div class="setting row" {id}>
			<span class="stext">
				<span class="slabel">{label}</span>
				<span class="sdesc">{desc}</span>
			</span>
			<button class="btn" type="button" {onclick}>{btn}</button>
		</div>
	{/snippet}

	{#snippet themeBody()}
		<ThemePicker onpick={() => showToast('Saved.')} />
	{/snippet}

	{#snippet hideAvatarRow()}
		<div class="setting" id="hideavatar">
			<Toggle
				label="Hide profile picture"
				checked={app.hideAvatar}
				onchange={(v) => {
					app.setHideAvatar(v);
					showToast('Saved.');
				}}
			>
				Show your initial instead of your Skyward photo everywhere in the app.{@render dev(true)}
			</Toggle>
			<div class="avprev">
				<span class="avbox" aria-hidden="true"><Avatar photo={profile?.photo ?? null} name={fname} size={46} /></span>
				<!-- one grid cell so the two lines cross over without the row changing size -->
				<span class="avtxt muted">
					{#key avPhoto === null}
						<span in:fade={{ duration: ms(220), delay: ms(60) }} out:fade={{ duration: ms(120) }}
							>{avPhoto ? 'Showing your photo' : 'Showing your initial'}</span
						>
					{/key}
				</span>
			</div>
		</div>
	{/snippet}

	{#snippet motionBody()}
		<div class="pick-field">
			<Select
				value={motion}
				options={MOTION_PREFS}
				label="Animations"
				onchange={(v) => {
					motion = v as MotionPref;
					setMotionPref(motion);
					showToast('Saved.');
				}}
			/>
		</div>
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

	{#snippet gpaRulesBody()}
		<div class="pick-field">
			<Select
				value={app.gpaRules}
				options={gpaRulesOptions}
				label="GPA system"
				onchange={(v) => {
					if (isGpaRules(v)) app.setGpaRules(v);
					showToast('Saved.');
				}}
			/>
		</div>
	{/snippet}

	{#snippet localNote()}
		<p class="muted fine">
			This needs the server to keep your Skyward login, and browser-only login is on.
			<button class="linkbtn" type="button" onclick={() => openMenu('storage')}>Change it in Storage</button>
		</p>
	{/snippet}

	{#snippet skywardBody()}
		{#if app.account?.localLogin}
			{@render localNote()}
		{:else}
			<form
				class="form"
				onsubmit={(e) => {
					e.preventDefault();
					saveSkyward();
				}}
			>
				<div class="pair">
					<Field label="PISD username" placeholder="first.last.1" bind:value={skyUser} disabled={!!busy} />
					<Field label="PISD password" type="password" bind:value={skyPw} disabled={!!busy} />
				</div>
				<button class="btn" type="submit" disabled={!!busy}
					>{busy === 'sky' ? 'Checking…' : 'Save & refresh'}</button
				>
			</form>
		{/if}
	{/snippet}

	{#snippet usernameBody()}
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
		{#if app.account?.localLogin}
			{@render localNote()}
		{:else}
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
		{/if}
	{/snippet}

	{#snippet pushOnNote()}
		<p class="muted fine">
			This can't be used while push is on. Remove every device under <button class="linkbtn" type="button" onclick={() => openMenu('push')}>Push</button> to turn it off.
		</p>
	{/snippet}

	{#snippet localRow()}
		{#if app.account?.tier === 2}
			{@render setting('locallogin', 'Browser-only login', 'Keep your Skyward login in this browser, not on the server.', pushOnNote)}
		{:else}
			<div class="setting" id="locallogin">
				<Toggle
					label="Browser-only login"
					checked={!!app.account?.localLogin}
					disabled={!!busy}
					onchange={openLocal}
				>
					The server stops keeping your Skyward login and your browser sends it with each refresh. It
					only works if your Skylight password and your Skyward password are the same.
				</Toggle>
				<div class="trust-note">
					<p>
						<strong>Less secure for your browser.</strong> Anything that can read this browser's storage
						can read your Skyward password: a malicious extension, a script injected into the page, or
						someone using your device.
					</p>
					<p>
						<strong>Nothing for the server to leak.</strong> The server keeps only a hash and no copy of
						your login, even encrypted. This changes the threat model, and suits you if you trust your
						device more than the server.
					</p>
					<p>The server still sees your password while you sign in and during each refresh.</p>
				</div>
			</div>
		{/if}
	{/snippet}

	{#snippet noStoreBody()}
		{#if app.account?.tier === 2}
			{@render pushOnNote()}
		{:else if app.account?.noStore}
			<p class="muted fine">
				Your grades and activity are kept only in this browser. Turning this off drops the history
				kept on this device, and the server starts keeping a fresh encrypted copy at your next
				refresh.
			</p>
			<form
				class="dform"
				onsubmit={(e) => {
					e.preventDefault();
					turnOffNs();
				}}
			>
				<Field
					label="Skylight password"
					type="password"
					bind:value={nsPw}
					autocomplete="current-password"
					disabled={!!busy}
				/>
				<button class="btn" type="submit" disabled={!nsPw || !!busy}
					>{busy === 'nostore' ? 'Turning off…' : 'Turn off'}</button
				>
			</form>
		{:else}
			<button
				class="stoprow"
				type="button"
				aria-expanded={nsOpen}
				aria-controls="nostore-panel"
				onclick={toggleNs}
			>
				<span>Keep my grades on this device only</span>
				<span class="stopchev" class:open={nsOpen}><Icon name="back" size={16} /></span>
			</button>
			{#if nsOpen}
				<div id="nostore-panel" class="stop" in:grow={{ duration: 340 }} out:grow={{ duration: 220 }}>
					<div class="trust-note">
						<p><strong>What happens:</strong></p>
						<ul>
							<li>The server deletes its encrypted copy of your grades and activity.</li>
							<li>This browser keeps your last sync and your activity instead.</li>
							<li>A new device or a cleared browser starts empty.</li>
							<li>Activity no longer follows you between devices.</li>
							<li>Push notifications can't be used.</li>
						</ul>
						<p>
							<strong>This adds almost no protection.</strong> The stored copy is already encrypted
							with a key only your password makes, so the server can't read it either way.
						</p>
					</div>
					<form
						class="form"
						onsubmit={(e) => {
							e.preventDefault();
							askNs();
						}}
					>
						<label class="chk">
							<input type="checkbox" bind:checked={nsC1} disabled={!!busy} />
							<span>I understand a new device or a cleared browser starts empty.</span>
						</label>
						<label class="chk">
							<input type="checkbox" bind:checked={nsC2} disabled={!!busy} />
							<span>I understand this adds almost no protection and push notifications can't be used.</span>
						</label>
						<Field label={`Type "${NS_PHRASE}" to continue`} bind:value={nsPhrase} disabled={!!busy} />
						<Field
							label="Skylight password"
							type="password"
							bind:value={nsPw}
							autocomplete="current-password"
							disabled={!!busy}
						/>
						<button class="btn del" type="submit" disabled={!nsReady || !!busy} in:btnIn={{ i: 0 }} out:btnOut={{ i: 0, n: 1 }}>Continue</button>
					</form>
				</div>
			{/if}
		{/if}
	{/snippet}

	{#snippet deleteBody()}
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
		<PushDevices bind:this={pushDev} onneedbg={askBg} />
	{/snippet}

	{#snippet kindsBody()}
		<div class="kinds">
			{#each notifyKinds as k (k.id)}
				<Toggle label={k.label} checked={app.notify[k.id]} onchange={(on) => toggleNotify(k.id, on)} />
			{/each}
		</div>
	{/snippet}

	{#snippet desktopRow()}
		<div class="setting" id="desktop">
			<Toggle
				label="Desktop notifications"
				checked={app.desktopAlerts}
				busy={deskBusy}
				disabled={!desktopSupported() || denied}
				onchange={toggleDesktop}
			>
				{#if !desktopSupported()}Not supported by this browser.{:else if denied}Blocked; allow
					notifications for this site in your browser settings.{:else}Shown when a check finds
					changes while this tab is in the background.{/if}{@render dev(true)}
			</Toggle>
		</div>
	{/snippet}

	{#snippet decoysRow()}
		<div class="setting" id="decoys">
			<Toggle label="Use decoys" checked={app.decoys} onchange={toggleDecoys}>
				Incognito shows believable fake numbers instead of blurring your real ones, which looks a bit
				less nice but keeps your grades much more private.{@render dev(true)}
			</Toggle>
		</div>
	{/snippet}

	{#snippet hideGpaRow()}
		<div class="setting" id="hidegpa">
			<Toggle label="Hide my GPA everywhere" checked={app.hideGpa} onchange={toggleHideGpa}>
				GPA numbers, cards and the GPA tab stay hidden until you turn this off.
			</Toggle>
		</div>
	{/snippet}

	{#snippet whatsNewRow()}
		<div class="setting" id="whatsnew">
			<Toggle label="Show what's new when I open Skylight" checked={app.whatsNew} onchange={toggleWhatsNew}>
				A short popup of the changes since your last visit.
			</Toggle>
		</div>
	{/snippet}

	{#snippet whatIfRow()}
		<div class="setting" id="whatif">
			<Toggle label="Save what-ifs to my account" checked={app.whatIfSave} onchange={toggleWhatIfSave}>
				Keep your what-if grades and GPA changes encrypted on the server so they follow you to other devices. Turning this off deletes the saved copy.
			</Toggle>
		</div>
	{/snippet}

	{#snippet hiddenBody()}
		{#if app.hiddenCourses.length}
			<ul class="hlist">
				{#each app.hiddenCourses as c (c.id)}
					<li class="hrow">
						<span class="hcname">{prettyCourse(c.name)}</span>
						<button class="btn" type="button" onclick={() => app.restoreCourse(c.id)}>Restore</button>
					</li>
				{/each}
			</ul>
			{#if app.hiddenCourses.length > 1}
				<button class="btn hall" type="button" onclick={() => app.restoreAll()}>Restore all</button>
			{/if}
		{:else}
			<p class="muted fine">No hidden classes.</p>
		{/if}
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
			<button class="btn primary" type="submit" disabled={!fbCanSend}
				>{fbBusy ? 'Sending…' : 'Send feedback'}</button
			>
		</form>
	{/snippet}

	<!-- shared by the desktop pane and the phone drill-down -->
	{#snippet categoryContent(id: MenuId)}
		{#if id === 'logins'}
			<section class="sgrp">
				<h2 class="msubh">Skyward</h2>
				<div class="scard">
					{@render setting('skyward', 'Skyward login', 'Skylight signs in to Skyward with this. Update it when your PISD password changes.', skywardBody)}
				</div>
			</section>
			<section class="sgrp">
				<h2 class="msubh">Skylight</h2>
				<div class="scard">
					{#if app.account}
						{@render setting('username', 'Skylight username', `Not your PISD username. Signed in as ${app.account.username}.`, usernameBody)}
					{/if}
					{@render setting('password', 'Skylight password', 'Not your Skyward one. Changing it signs out other devices.', passwordBody)}
				</div>
			</section>
		{:else if id === 'storage'}
			<div class="scard">
				{@render localRow()}
				{@render setting('nostore', 'Device-only grades', 'Keep your grades and activity in this browser, not on the server.', noStoreBody)}
			</div>
		{:else if id === 'delete'}
			<div class="scard danger">
				{@render setting('delete', 'Delete everything', "This deletes your account and everything stored for it. You can undo it for 5 minutes, then it's gone for good.", deleteBody, true)}
			</div>
		{:else if id === 'appearance'}
			<section class="sgrp">
				<h2 class="msubh">Theme</h2>
				<div class="scard">
					{@render setting('appearance', 'Theme', 'Pick a color theme.', themeBody)}
				</div>
			</section>
			<section class="sgrp">
				<h2 class="msubh">Display</h2>
				<div class="scard">
					{@render setting('motion', 'Animations', 'Match device turns them off when the device asks for less motion.', motionBody, false, true)}
				</div>
			</section>
			<section class="sgrp">
				<h2 class="msubh">Grades</h2>
				<div class="scard">
					{@render setting('defaultgpa', 'Home screen', 'Which GPA and grade lead on the phone home screen.', defaultGpaBody)}
					{@render setting('gparules', 'GPA rules', 'Plano uses different GPA rules from the class of 2030 on. Pick yours if the automatic one is wrong.', gpaRulesBody)}
				</div>
			</section>
		{:else if id === 'privacy'}
			<div class="scard">
				{@render decoysRow()}
				{@render hideAvatarRow()}
				{@render hideGpaRow()}
			</div>
		{:else if id === 'hidden'}
			<div class="scard">
				{@render setting('hidden', 'Hidden classes', 'Classes you removed show up nowhere else in Skylight.', hiddenBody)}
			</div>
		{:else if id === 'push'}
			<div class="scard">
				{@render setting('notifications', 'Push notifications', `${pushDesc}.`, pushBody)}
				{@render setting('kinds', 'Notify me about', 'Applies to push, desktop and in-app alerts. Activity still lists everything.', kindsBody)}
				{#if !mobileOs}
					{@render desktopRow()}
				{/if}
			</div>
		{:else if id === 'sync'}
			<div class="scard">
				{@render whatsNewRow()}
				{#if app.serverMode && !app.account?.noStore}
					{@render whatIfRow()}
				{/if}
			</div>
		{:else}
			<div class="scard">
				{#if !isInstalled()}
					{@render action('install', 'Install Skylight', 'Open it from your home screen or desktop like any other app.', 'Show me how', () => (app.installAsked = true))}
				{/if}
				{@render action('help', 'Replay the tour', 'Walk through the main screens again, from grades to notifications.', 'Replay', () => app.replayTutorial())}
				{@render setting('feedback', 'Send feedback', 'A bug, an idea, or anything else.', feedbackBody)}
			</div>
		{/if}
	{/snippet}

	<!-- plain menu list that opens into a subpage at every width -->
	<div class="mstage" class:open={urlMenu !== null} style:--pad="{MSTAGE_PAD}px" bind:this={stage}>
		{#if urlMenu === null}
			<div class="mlist" in:cover out:cover={{ out: true }}>
				<div class="mprofile">
					<Avatar photo={profile?.photo ?? null} name={fname} size={46} />
					<div class="mpwho">
						<div class="mpname">{fname || 'You'}</div>
						<div class="muted mpline">
							{app.account?.username ?? 'Demo'}
						</div>
					</div>
					<button type="button" class="btn mpout" onclick={askOut} disabled={busy === 'out'}
						><span class="mpin"><Icon name="leave" size={15} /><span class="mpt">Sign out</span></span></button
					>
				</div>
				{#each mgroups as g (g.label)}
					<div class="mgroup">
						<p class="mglabel">{g.label}</p>
						<div class="mrows">
							{#each g.items as m (m.id)}
								<button type="button" class="mcatrow" class:danger={m.id === 'delete'} data-menu={m.id} onclick={() => openMenu(m.id)}>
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
				<p class="ver faint">Skylight v{version} · Copyright 2026 henxdl</p>
			</div>
		{:else}
			<div class="msub" in:card out:card={{ out: true }} onintroend={wipeEnd} onoutroend={wipeEnd}>
				<div class="mcolumn">
					{#if !narrow}
						<button type="button" class="subback" onclick={closeMenu} bind:this={backEl} aria-label="Back to settings">
							<Icon name="back" size={16} /><span>{mlabel}</span>
						</button>
					{/if}
					{@render categoryContent(urlMenu)}
				</div>
			</div>
		{/if}
	</div>
	</div>

	{#if needBgOpen}
		<Sheet bind:panel={needBgEl} onclose={closeBg} locked={busy === 'tier'} labelledby="bg-modal-title" describedby="bg-modal-body" outside={false} width="420px" enter={noAnim} leave={noAnim} backMs={0}>
			<div class="tier-modal">
				{#if !app.account || !app.features.backgroundSync}
					<h3 id="bg-modal-title">Alerts aren't available here</h3>
					<p class="muted fine" id="bg-modal-body">
						{#if !app.account}Push notifications need an account.{:else}This server doesn't have
							push notifications enabled.{/if}
					</p>
					<div class="acts">
						<button class="btn" type="button" onclick={closeBg}>Not now</button>
						{#if !app.account}
							<a class="btn primary" href="/app/signup">Create an account</a>
						{/if}
					</div>
				{:else}
					<h3 id="bg-modal-title">Turn on push notifications</h3>
					<div id="bg-modal-body" class="bgtext">
						<p class="muted fine">
							To alert you with Skylight closed, the server keeps a second key that can open your
							data. If someone stole the database and that server key, they could read your Skyward
							login.
						</p>
					</div>
					<form
						class="form"
						onsubmit={(e) => {
							e.preventDefault();
							confirmBg();
						}}
					>
						<Field
							label="Skylight password"
							type="password"
							bind:value={bgPw}
							autocomplete="current-password"
							disabled={busy === 'tier'}
						/>
						<div class="acts">
							<button class="btn" type="button" onclick={closeBg} disabled={busy === 'tier'}>Cancel</button>
							<button class="btn primary" type="submit" disabled={busy === 'tier' || !bgPw}
								>{busy === 'tier' ? 'Turning on…' : 'Turn on alerts'}</button
							>
						</div>
					</form>
				{/if}
			</div>
		</Sheet>
	{/if}

	{#if outOpen}
		<Sheet onclose={closeOut} locked={busy === 'out'} labelledby="out-modal-title" describedby="out-modal-body" outside={false} width="420px" enter={noAnim} leave={noAnim} backMs={0}>
			<div class="tier-modal">
				<h3 id="out-modal-title">Sign out?</h3>
				<p class="muted fine" id="out-modal-body">{outLoss}</p>
				<div class="acts">
					<button class="btn" type="button" onclick={closeOut} disabled={busy === 'out'}>Cancel</button>
					<button class="btn fire" type="button" onclick={signOut} disabled={busy === 'out'}
						>{busy === 'out' ? 'Signing out…' : 'Sign out'}</button
					>
				</div>
			</div>
		</Sheet>
	{/if}

	{#if nsSure}
		<Sheet bind:panel={nsEl} onclose={closeNs} locked={busy === 'nostore'} labelledby="ns-modal-title" describedby="ns-modal-body" outside={false} width="420px" enter={noAnim} leave={noAnim} backMs={0}>
			<div class="tier-modal">
				<h3 id="ns-modal-title">Are you sure?</h3>
				<div id="ns-modal-body" class="bgtext">
					<p class="muted fine">
						The server deletes its copy of your grades and activity, and only this browser keeps
						them from now on. You can turn this off any time in Settings.
					</p>
					<p class="muted fine" aria-live="polite">
						{nsLeft > 0 ? `You can confirm in ${NS_WAIT} seconds.` : 'You can confirm now.'}
					</p>
				</div>
				<div class="acts">
					<button class="btn" type="button" onclick={closeNs} disabled={busy === 'nostore'}>Cancel</button>
					<button class="btn fire" type="button" onclick={confirmNs} disabled={busy === 'nostore' || nsLeft > 0}
						>{busy === 'nostore' ? 'Turning on…' : nsLeft > 0 ? `Keep grades on this device (${nsLeft})` : 'Keep grades on this device'}</button
					>
				</div>
			</div>
		</Sheet>
	{/if}

	{#if localOpen}
		<Sheet bind:panel={localEl} onclose={closeLocal} locked={busy === 'local'} labelledby="local-modal-title" outside={false} width="420px" enter={noAnim} leave={noAnim} backMs={0}>
			<div class="tier-modal">
				<h3 id="local-modal-title">{localTo ? 'Keep your login in this browser' : 'Turn off browser-only login'}</h3>
				<p class="muted fine">
					{#if localTo}
						Use the one password that signs in to both Skylight and Skyward. It is checked against
						both before anything changes.
					{:else}
						Enter your Skyward username and the password for both. Skylight will store the login
						again, encrypted.
					{/if}
				</p>
				<form
					class="form"
					onsubmit={(e) => {
						e.preventDefault();
						confirmLocal();
					}}
				>
					<Field label="PISD username" placeholder="first.last.1" bind:value={localUser} disabled={busy === 'local'} />
					<Field
						label="Skylight and Skyward password"
						type="password"
						bind:value={localPw}
						autocomplete="current-password"
						disabled={busy === 'local'}
					/>
					<div class="acts">
						<button class="btn" type="button" onclick={closeLocal} disabled={busy === 'local'}>Cancel</button>
						<button class="btn primary" type="submit" disabled={busy === 'local' || !localPw || !localUser.trim()}
							>{busy === 'local' ? 'Checking…' : localTo ? 'Turn on' : 'Turn off'}</button
						>
					</div>
				</form>
			</div>
		</Sheet>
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
	/* sticky, a slide transforms the page and a fixed fade re-anchored to it mid slide */
	.fade.bottom {
		--under: 56px; /* shell/main padding past the page */
		display: block;
		position: sticky;
		bottom: 0;
		height: 36px;
		margin: calc(var(--under) - 36px) 0 calc(0px - var(--under));
		z-index: 15;
		background: linear-gradient(to bottom, transparent, var(--bg));
	}
	@media (min-width: 761px) and (max-width: 1024px) {
		.fade.bottom {
			--under: 44px;
		}
	}
	/* flush on the phone's 68px bottom nav */
	@media (max-width: 760px) {
		.fade.bottom {
			bottom: 68px;
		}
	}
	/* nothing above the header's bottom edge shows through it once it's clear, and the bottom fade is 36px */
	/* not .sbody, that's each setting's flex body, sharing it made this a padded flex column that shrank the centred stage to its content */
	.swrap { --fd-c: transparent; --fd-bh: 36px; }
	.ver {
		margin: 10px 0 0;
		text-align: center;
		font-size: var(--fs-sm);
	}
	.head p {
		margin: 0;
		font-size: var(--fs-base);
	}

	.fine {
		font-size: var(--fs-sm);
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

	.trust-note {
		border: 1px solid color-mix(in srgb, var(--warn) 45%, var(--border));
		background: color-mix(in srgb, var(--warn) 9%, transparent);
		border-radius: var(--radius-md);
		padding: 10px 14px;
		font-size: var(--fs-sm);
		line-height: 1.5;
		color: var(--text-2);
	}
	.trust-note strong {
		color: var(--text);
	}
	.trust-note p {
		margin: 0;
	}
	.trust-note p + p {
		margin-top: 6px;
	}
	.trust-note ul {
		margin: 4px 0 0;
		padding-left: 1.2em;
	}
	.stop { display: flex; flex-direction: column; gap: 12px; }
	.stoprow {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		width: 100%;
		padding: 10px 14px;
		border: 1px solid color-mix(in srgb, var(--bad) 40%, var(--border));
		border-radius: var(--radius-md);
		background: color-mix(in srgb, var(--bad) 8%, transparent);
		color: var(--bad);
		font: inherit;
		font-size: var(--fs-base);
		font-weight: 600;
		text-align: left;
		cursor: pointer;
		transition: background-color 0.2s ease;
	}
	.stoprow:hover { background: color-mix(in srgb, var(--bad) 14%, transparent); }
	.stoprow:focus-visible { outline: 2px solid var(--bad); outline-offset: 2px; }
	.stopchev { display: flex; transform: rotate(270deg); transition: transform 0.25s cubic-bezier(0.25, 1, 0.5, 1); }
	.stopchev.open { transform: rotate(90deg); }
	:global(:root[data-motion='reduce']) .stopchev { transition: none; }
	.chk { display: flex; align-items: flex-start; gap: 10px; font-size: var(--fs-base); line-height: 1.45; color: var(--text-2); cursor: pointer; }
	.chk input { margin-top: 3px; accent-color: var(--bad); }
	.bgtext { display: flex; flex-direction: column; gap: 8px; }
	.btn.fire {
		background: var(--bad);
		color: var(--accent-text);
		border-color: var(--bad);
	}

	.scard {
		overflow: hidden;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: var(--surface);
	}
	.scard.danger { border-color: color-mix(in srgb, var(--bad) 35%, var(--border)); }
	.sgrp { display: flex; flex-direction: column; gap: 6px; }
	.setting {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 14px 16px;
	}
	.setting + .setting { border-top: 1px solid var(--border); }
	.setting.row { flex-direction: row; align-items: center; justify-content: space-between; gap: 16px; }
	.setting.row .btn { flex: none; }
	.setting.danger .slabel { color: var(--bad); }
	.stext { min-width: 0; display: flex; flex-direction: column; }
	.slabel, .setting > :global(.tgl .lab) { font-size: var(--fs-base); font-weight: 600; }
	.sdesc { margin-top: 3px; font-size: var(--fs-sm); line-height: 1.45; color: var(--text-3); }
	.sdev { display: block; margin-top: 4px; font-size: var(--fs-sm); color: var(--text-3); }
	.fine .linkbtn { font-size: inherit; }
	.sbody { display: flex; flex-direction: column; gap: 12px; }
	.sbody p { margin: 0; }

	.fb-field {
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: var(--fs-sm);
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
		border-radius: var(--radius-md);
		border: 1px solid var(--border);
		background: var(--surface);
		color: inherit;
		font: inherit;
		font-size: var(--fs-md);
		resize: vertical;
	}
	.fb-note {
		margin: -4px 0 0;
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
	.tier-modal h3 {
		margin: 0 0 6px;
		font-size: var(--fs-md);
	}
	.tier-modal .form {
		margin-top: 12px;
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
	.htback { padding: 0; border: 0; background: none; color: inherit; font: inherit; letter-spacing: inherit; text-align: left; cursor: pointer; transition: color 0.2s ease; }
	@media (hover: hover) { .htback:hover { color: var(--text-2); } }
	.subback { display: inline-flex; align-items: center; gap: 6px; margin: 0 0 10px -6px; padding: 4px 10px 4px 4px; border: 0; border-radius: var(--radius-md); background: none; color: var(--text); font: inherit; font-size: var(--fs-lg); font-weight: 650; letter-spacing: -0.01em; cursor: pointer; }
	.subback :global(svg) { color: var(--text-2); transition: color 0.2s ease, transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1); }
	/* underline grows in from the chevron's side, and the chevron leans back the way it goes */
	.subback span { background: linear-gradient(currentColor, currentColor) 0 100% / 0 2px no-repeat; padding-bottom: 2px; transition: background-size 0.25s ease; }
	@media (hover: hover) {
		.subback:hover span { background-size: 100% 2px; }
		.subback:hover :global(svg) { color: var(--text); transform: translateX(-3px); }
	}
	.subback:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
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
		width: 44px;
		height: 44px;
		margin: -8px -8px -8px -14px;
		color: var(--text-2);
		flex: none;
		border-radius: 999px;
		transition: color 0.2s ease, background-color 0.2s ease;
	}
	@media (hover: hover) { .back:hover { color: var(--text); } }
	.back:active { background: var(--surface-2); }
	.back:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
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
		font-size: var(--fs-sm);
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
	:global(:root[data-motion='reduce']) .mpin,
	:global(:root[data-motion='reduce']) .mpt::after {
		transition: none;
	}
	:global(:root[data-motion='reduce']) .mpout:hover:not(:disabled) .mpin,
	:global(:root[data-motion='reduce']) .mpout:focus-visible .mpin {
		transform: none;
	}
	.mcatrow.danger .mcatlabel,
	.mcatrow.danger .mcaticon {
		color: var(--bad);
	}
	.mpname {
		font-size: var(--fs-base);
		font-weight: 600;
	}
	.mpline {
		font-size: var(--fs-sm);
		margin-top: 1px;
	}
	/* both pages share one grid cell so they can slide past each other, capped and centered past phone width */
	.mstage {
		/* content starts below the header's fade so the first label isn't faded at scroll 0 */
		padding-top: var(--pad);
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
	/* the menu always paints over the list, whichever one is arriving */
	.msub { position: relative; z-index: 1; }
	.mstage.open > .mlist,
	.mstage:not(.open) > .msub {
		position: absolute;
		top: var(--shift, 0);
		left: 0;
		right: 0;
		max-height: var(--room, none);
		overflow: clip;
	}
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
		font-size: var(--fs-sm);
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}
	.mrows {
		overflow: hidden;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: var(--surface);
	}
	.hlist { margin: 0; padding: 0; list-style: none; }
	.hrow { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 0; }
	.hrow + .hrow { border-top: 1px solid var(--border); }
	.hcname { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--fs-base); }
	.hall { align-self: flex-start; }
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
		border-radius: var(--radius-sm);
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
		font-size: var(--fs-base);
		font-weight: 600;
	}
	.mcatdesc {
		font-size: var(--fs-sm);
	}
	.kinds { display: flex; flex-direction: column; gap: 14px; }
	.avprev { display: flex; align-items: center; gap: 12px; }
	.avbox { display: flex; flex: none; }
	.avtxt { display: grid; font-size: var(--fs-sm); }
	.avtxt > * { grid-area: 1 / 1; }
	.mcolumn {
		display: flex;
		flex-direction: column;
		gap: 18px;
	}
	.msubh { margin: 0; padding: 0 4px; color: var(--text-3); font-size: var(--fs-sm); font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; }

	@media (max-width: 760px) {
		.head {
			gap: 4px;
			padding: 4px 0 14px;
			margin: -4px 0 0;
		}
		.htitle h1 {
			font-size: var(--fs-lg);
		}
	}
</style>
