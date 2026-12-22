<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	// mounted once in +layout.svelte so it survives every nav the tour itself triggers
	import { tick, untrack } from 'svelte';
	import { page } from '$app/state';
	import { gotoApp } from '$lib/navigate';
	import { appPath } from '$lib/site';
	import { bounceOut, cubicOut } from 'svelte/easing';
	import { MediaQuery } from 'svelte/reactivity';
	import { fade, fly } from 'svelte/transition';
	import Confetti from '$lib/components/Confetti.svelte';
	import ThemePicker from '$lib/components/ThemePicker.svelte';
	import Select from '$lib/components/Select.svelte';
	import Toggle from '$lib/components/Toggle.svelte';
	import { DEFAULT_GPAS, type DefaultGpa } from '$lib/defaultGpa';
	import { trackTour, type TourExit } from '$lib/analytics';
	import { layer } from '$lib/layers';
	import { ms } from '$lib/motion';
	import { SheetGesture } from '$lib/sheetGesture.svelte';
	import { disablePush, enablePush, pushSupported } from '$lib/push';
	import { app } from '$lib/state.svelte';

	let { root }: { root?: HTMLElement } = $props();

	interface Step {
		title: string;
		body: string;
		anchor?: string;
		path?: string;
		notify?: boolean;
		hideGpa?: boolean;
		theme?: boolean;
		whatsNew?: boolean;
		defaultGpa?: boolean;
	}

	const firstName = $derived(
		app.snapshot?.profile?.firstName ||
			(app.account?.username ? app.account.username.split(/[.@]/)[0] : '') ||
			'there'
	);
	const isIos = typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent);
	const installedHome =
		typeof matchMedia !== 'undefined' &&
		(matchMedia('(display-mode: standalone)').matches ||
			(navigator as Navigator & { standalone?: boolean }).standalone === true);
	const canPush = $derived(
		!!(
			app.account?.tier === 2 &&
			app.features.backgroundSync &&
			app.features.pushPublicKey &&
			pushSupported()
		)
	);

	const phone = new MediaQuery('(max-width: 760px)', false);

	// fixed when the tour opens, flipping hide gpa mid-tour would add or drop steps and shift the index
	let gpaHiddenAtOpen = $state(app.hideGpa);
	const steps = $derived.by<Step[]>(() => {
		return [
			{
				title: `Hi, ${firstName}`,
				body: 'A one minute tour. Skip any time.',
				theme: true
			},
			{
				title: 'Skylight',
				body: 'Your Skyward grades, rebuilt from the real assignments.'
			},
			{
				title: 'Navigation',
				anchor: 'nav[aria-label="Main"] .links',
				path: '/app',
				body: app.hideGpa
					? phone.current
						? 'Grades and activity live here.'
						: 'Grades, attendance and activity live here.'
					: phone.current
						? 'Grades, activity and GPA live here.'
						: 'Grades, GPA, attendance and activity live here.'
			},
			{
				title: 'At a glance',
				anchor: '.card.stats',
				path: '/app',
				body: "This week's average and recent grades."
			},
			{
				title: 'Classes',
				anchor: '.card.grades',
				path: '/app',
				body: 'Tap a class for assignments or a what-if.'
			},
			...(gpaHiddenAtOpen
				? []
				: [
						{
							title: 'GPA',
							anchor: '.tiles',
							path: '/app/gpa',
							defaultGpa: true,
							body: 'Ranked, cumulative and unweighted, the Plano way.'
						}
					]),
			{
				title: 'Hide your GPA',
				anchor: '#hidegpa',
				// settings only mounts the open menu, so #hidegpa needs ?s=privacy
				path: '/app/settings?s=privacy',
				hideGpa: true,
				body: app.hideGpa ? 'Your GPA is hidden. Turn it back on here.' : 'Keep your GPA out of sight everywhere with one switch.'
			},
			{
				title: !canPush ? 'Notifications' : 'Alerts',
				anchor: '#notifications',
				// settings only mounts the open menu, so #notifications needs ?s=push
				path: '/app/settings?s=push',
				notify: true,
				body:
					!canPush
						? 'Get notified while this tab is open.'
						: 'Get notified even when Skylight is closed.'
			},
			{
				title: "What's new",
				anchor: '#whatsnew',
				// like push above, the row only exists once its submenu (sync) is open
				path: '/app/settings?s=sync',
				whatsNew: true,
				body: 'A short popup after updates.'
			},
			{
				title: 'Settings',
				// the settings link is hidden on phones, settings opens from the account menu there
				anchor: phone.current ? 'nav[aria-label="Main"] [aria-controls="account-menu"]' : 'a[aria-label="Settings"]',
				path: '/app/settings',
				body: phone.current ? 'Settings are in the account menu. Replay this tour there any time.' : 'Replay this tour here any time.'
			},
			{
				title: "That's all!",
				path: '/app',
				body: 'Go check your grades.'
			}
		];
	});

	let index = $state(0);
	let resume = false;
	// last anchor box, kept when a step has none so the spotlight fades out instead of snapping
	let rect = $state({ top: 0, left: 0, width: 0, height: 0 });
	let has = $state(false);
	let navigating = $state(false);
	let panel = $state<HTMLDivElement | null>(null);
	let opener: HTMLElement | null = null;
	let busy = $state(false);
	let card = $state({ top: 0, left: 0 });
	let placed = $state(false);
	let runId = 0;
	let raf = 0;
	let confetti: Confetti;
	let bodyEl = $state<HTMLDivElement | null>(null);
	// px off the bottom edge, for a target the docked sheet would cover
	let lift = $state(0);

	// dragging the card away only moves on a step, a stray swipe shouldn't end the whole tour
	const g = new SheetGesture(
		() => {
			if (index < steps.length - 1) g.reset();
			next();
		},
		() => navigating
	);
	const move = $derived.by(() => {
		if (!phone.current) return null;
		const t = g.transition;
		return t === 'none' ? t : `${t}, bottom ${ms(300)}ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity ${ms(200)}ms ease`;
	});

	const step = $derived(steps[index] ?? steps[0]!); // steps is never empty, this just satisfies ts
	const progress = $derived(Math.round(((index + 1) / steps.length) * 100));

	const EDGE = 12;
	const GAP = 14;

	const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

	// a step path may carry a query (settings menus live in ?s=), which has to match too
	function here(path: string): boolean {
		const [p = '', q] = path.split('?');
		return p === appPath(page.url) && (q == null || page.url.search === `?${q}`);
	}

	async function findAnchor(selector?: string): Promise<Element | null> {
		if (!selector) return null;
		for (let n = 0; n < 30; n++) {
			const el = document.querySelector(selector);
			if (el) return el;
			await frame();
		}
		return null;
	}

	// the entrance transition moves anchors for a few hundred ms, measuring early misses the target
	async function settle() {
		const running = document
			.getAnimations()
			.filter((a) => a.effect?.getTiming().iterations !== Infinity)
			.map((a) => a.finished.catch(() => {}));
		await Promise.race([Promise.all(running), new Promise((resolve) => setTimeout(resolve, 600))]);
	}

	function measure() {
		const el = step.anchor ? document.querySelector(step.anchor) : null;
		has = !!el;
		if (el) {
			const r = el.getBoundingClientRect();
			const pad = 8;
			rect = {
				top: r.top - pad,
				left: r.left - pad,
				width: r.width + pad * 2,
				height: r.height + pad * 2
			};
		}
		place();
	}

	// below the anchor when it fits, else above, clamped so the buttons stay on screen
	function place() {
		if (!panel) return;
		const vw = innerWidth;
		const vh = innerHeight;
		const pw = panel.offsetWidth;
		const ph = panel.offsetHeight;
		if (phone.current) {
			const covered = has && rect.top + rect.height > vh - ph - GAP;
			// a target too tall to clear stays docked, its top still shows
			lift = covered && rect.top - GAP - ph >= EDGE ? vh - rect.top + GAP : 0;
			placed = true;
			return;
		}
		let top = vh - ph - 32;
		let left = (vw - pw) / 2;
		if (has) {
			const below = rect.top + rect.height + GAP;
			const above = rect.top - GAP - ph;
			top = below + ph <= vh - EDGE || above < EDGE ? below : above;
			left = rect.left;
		}
		const maxTop = Math.max(EDGE, vh - ph - EDGE);
		const maxLeft = Math.max(EDGE, vw - pw - EDGE);
		card = {
			top: Math.max(EDGE, Math.min(top, maxTop)),
			left: Math.max(EDGE, Math.min(left, maxLeft))
		};
		placed = true;
	}

	function scheduleMeasure() {
		cancelAnimationFrame(raf);
		raf = requestAnimationFrame(measure);
	}

	async function goToStep(i: number) {
		const target = steps[i];
		if (!target) return;
		const id = ++runId;
		index = i;
		const moved = !!target.path && !here(target.path);
		// the card leaves on the click: straight to the anchor when it's already on screen, else to the dock while the page changes
		if (moved) {
			has = false;
			place();
		} else measure();
		if (moved) {
			navigating = true;
			try {
				await gotoApp(location.hostname, target.path!);
			} finally {
				navigating = false;
			}
		}
		await tick();
		await frame();
		if (moved) {
			const early = target.anchor ? document.querySelector(target.anchor) : null;
			if (early && id === runId) measure();
			await settle();
		}
		const el = await findAnchor(target.anchor);
		if (id !== runId) return;
		if (el) {
			const r = el.getBoundingClientRect();
			const floor = phone.current && panel ? innerHeight - panel.offsetHeight - GAP : innerHeight - EDGE;
			if (r.top < EDGE || r.bottom > floor) el.scrollIntoView({ block: phone.current ? 'start' : 'center' });
		}
		measure();
	}

	// tour stats are anonymous counters, a view is how long the step sat on screen
	let viewAt = 0;
	let tourAt = 0;
	let furthest = 0;
	function leave(exit: TourExit) {
		if (!viewAt) return;
		trackTour({ step: index, ms: Date.now() - viewAt, exit });
		viewAt = 0;
	}

	function next() {
		if (index < steps.length - 1) {
			leave('next');
			viewAt = Date.now();
			furthest = Math.max(furthest, index + 1);
			void goToStep(index + 1);
		} else {
			// only "Done" on the last step celebrates, Skip and Escape go through skip()
			leave('next');
			trackTour({ done: Date.now() - tourAt });
			confetti.fire();
			void finish();
		}
	}
	function back() {
		if (index > 0) {
			leave('back');
			viewAt = Date.now();
			void goToStep(index - 1);
		}
	}
	function skip() {
		leave('skip');
		trackTour({ skip: furthest + 1 });
		// skipped before the notifications step, so NotifyPrompt asks about them later instead
		if (furthest < steps.findIndex((s) => s.notify)) {
			try {
				localStorage.setItem('skylight:tour-skipped', String(Date.now()));
			} catch {
				/* blocked storage just means no follow-up prompt */
			}
		}
		void finish();
	}
	async function finish() {
		resume = false;
		await app.markTutorialSeen();
		// app root is inert until the close effect runs, let it flush before refocusing
		await tick();
		opener?.focus();
		opener = null;
	}

	let err = $state('');
	async function toggleNotifications(on: boolean) {
		busy = true;
		err = '';
		try {
			if (canPush && app.features.pushPublicKey) {
				if (on) await enablePush(app.features.pushPublicKey);
				else await disablePush();
				await app.refreshMe();
			} else {
				// a refused permission ask doesn't throw, it just leaves alerts off, so say why here
				await app.setDesktopAlerts(on);
				if (on && !app.desktopAlerts) {
					err =
						typeof Notification !== 'undefined' && Notification.permission === 'denied'
							? 'Notifications are blocked in your browser settings.'
							: 'Notifications stayed off.';
				}
			}
		} catch (e) {
			err = e instanceof Error ? e.message : 'Could not turn on notifications.';
		} finally {
			busy = false;
			// the notice grows the card, so re-clamp it onto the screen
			await tick();
			scheduleMeasure();
		}
	}

	function onKeydown(e: KeyboardEvent) {
		if (!app.tutorialOpen) return;
		const t = e.target as Element | null;
		const field = !!t?.closest?.('input, textarea, select, [role="listbox"], [role="combobox"], [aria-haspopup], [role="radiogroup"], [contenteditable="true"]');
		if (e.key === 'ArrowRight' && !field) next();
		else if (e.key === 'ArrowLeft' && !field) back();
		else if (e.key === 'Tab' && panel) {
			// keep focus inside the tour, Escape is the way out
			const items = [
				...panel.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input')
			];
			const first = items[0];
			const last = items.at(-1);
			if (!first || !last) return;
			if (!panel.contains(document.activeElement)) {
				e.preventDefault();
				first.focus();
			} else if (e.shiftKey && document.activeElement === first) {
				e.preventDefault();
				last.focus();
			} else if (!e.shiftKey && document.activeElement === last) {
				e.preventDefault();
				first.focus();
			}
		}
	}

	const abandon = () => leave('hide');

	$effect(() => {
		app.tourOpen = app.tutorialOpen;
	});
	$effect(() => {
		if (app.tutorialOpen) return layer(skip);
	});

	$effect(() => {
		if (!app.tutorialOpen) return;
		// only opening should start the tour; reading steps or page state here would reset it on every sync
		untrack(() => {
			if (resume) return void goToStep(index);
			resume = true;
			gpaHiddenAtOpen = app.hideGpa;
			opener = document.activeElement as HTMLElement | null;
			// opened from settings means a replay, anything else is the first run
			trackTour(appPath(page.url).startsWith('/app/settings') ? 'replay' : 'start');
			tourAt = viewAt = Date.now();
			furthest = 0;
			index = 0;
			placed = false;
			lift = 0;
			g.reset();
			panel?.focus({ preventScroll: true });
			void goToStep(0);
		});
		window.addEventListener('pagehide', abandon);
		window.addEventListener('resize', scheduleMeasure);
		window.addEventListener('scroll', scheduleMeasure, { passive: true, capture: true });
		return () => {
			window.removeEventListener('pagehide', abandon);
			window.removeEventListener('resize', scheduleMeasure);
			window.removeEventListener('scroll', scheduleMeasure, { capture: true });
			cancelAnimationFrame(raf);
		};
	});

	$effect(() => {
		if (bodyEl && phone.current) return g.bind(bodyEl, false);
	});
	$effect(() => () => g.destroy());

	// declared after the open effect so the opener is captured before the app goes inert
	$effect(() => {
		if (!app.tutorialOpen || !root) return;
		const appRoot = root;
		appRoot.inert = !(step.hideGpa && has);
		return () => {
			appRoot.inert = false;
		};
	});
</script>

<svelte:window onkeydown={onKeydown} />

<!-- outside tutorialOpen so the burst outlives finish() closing the tour -->
<Confetti bind:this={confetti} />

{#if app.tutorialOpen}
	<div
		class="backdrop"
		class:off={has}
		aria-hidden="true"
		in:fade={{ duration: ms(150) }}
		out:fade={{ duration: ms(300) }}
	></div>
	{#if step.hideGpa && has}
		<!-- the app isn't inert on this step, this catches every click outside the real switch -->
		<div
			class="shield"
			aria-hidden="true"
			style:clip-path="polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, {rect.left}px {rect.top}px, {rect.left + rect.width}px {rect.top}px, {rect.left + rect.width}px {rect.top + rect.height}px, {rect.left}px {rect.top + rect.height}px, {rect.left}px {rect.top}px)"
		></div>
	{/if}
	<div
		class="spotlight"
		class:off={!has}
		aria-hidden="true"
		style:top="{rect.top}px"
		style:left="{rect.left}px"
		style:width="{rect.width}px"
		style:height="{rect.height}px"
		out:fade={{ duration: ms(300) }}
	></div>

	<div
		class="card panel"
		class:unplaced={!placed}
		class:lifted={lift > 0}
		class:dragging={g.dragging}
		data-sheet
		role="dialog"
		aria-modal="true"
		aria-label="Skylight tour"
		bind:this={panel}
		tabindex="-1"
		style:top="{card.top}px"
		style:left="{card.left}px"
		style:bottom={phone.current ? `${lift}px` : null}
		style:transform={phone.current && g.dragY ? `translateY(${g.dragY}px)` : null}
		style:transition={move}
		in:fly={{ y: 10, duration: ms(200), easing: cubicOut }}
		out:fade={{ duration: ms(120) }}
	>
		{#if phone.current}
			<div class="chrome" onpointerdown={g.grab} role="presentation">
				<i class="grabber" aria-hidden="true" title="Drag down for the next step"></i>
			</div>
		{/if}
		<div class="tbody" bind:this={bodyEl}>
			<div class="topline">
				<span class="count">Tour · {index + 1}/{steps.length}</span>
				<div class="bar"><span style:width="{progress}%"></span></div>
			</div>
			<h2>{step.title}</h2>
			<!-- keyed on the text so a body that changes in place, like hide gpa's, swaps instead of snapping -->
			<div class="bodyswap">
				{#key step.body}
					<p in:fly={{ y: 6, duration: ms(220), delay: ms(90), easing: cubicOut }} out:fade={{ duration: ms(90) }}>{step.body}</p>
				{/key}
			</div>

			{#if step.theme}
				<div class="theme-row"><ThemePicker fade /></div>
			{/if}

			{#if step.notify}
				<div class="notify-row">
					{#if !canPush}
						<Toggle
							label="Enable notifications"
							checked={app.desktopAlerts}
							busy={busy}
							onchange={toggleNotifications}
						/>
					{:else if isIos && !installedHome}
						<p class="faint small">
							Add Skylight to your Home Screen first.
						</p>
					{:else}
						<Toggle
							label="Enable push notifications"
							checked={app.pushDevices > 0}
							busy={busy}
							onchange={toggleNotifications}
						/>
					{/if}
					{#if err}
						<!-- keyed so a repeat refusal replays the drop-in -->
						{#key err}
							<p
								class="notice"
								role="alert"
								in:fly={{ y: -28, duration: ms(650), easing: bounceOut }}
								out:fade={{ duration: ms(120) }}
							>
								{err}
							</p>
						{/key}
					{/if}
				</div>
			{/if}

			{#if step.whatsNew}
				<div class="notify-row">
					<Toggle label="Show what's new" checked={app.whatsNew} onchange={(on) => app.setWhatsNew(on)} />
				</div>
			{/if}

			{#if step.defaultGpa}
				<div class="notify-row">
					<label class="gpa-pick">
						<span>Phone home screen shows</span>
						<Select
							value={app.defaultGpa}
							options={DEFAULT_GPAS.map((g) => ({ value: g.id, label: g.label }))}
							label="Phone home screen shows"
							auto
							onchange={(v) => app.setDefaultGpa(v as DefaultGpa)}
						/>
					</label>
				</div>
			{/if}

			<div class="actions">
				<button class="btn linkbtn" onclick={skip} disabled={navigating}>Skip</button>
				<div class="steps">
					{#if index > 0}<button class="btn" onclick={back} disabled={navigating}>Back</button>{/if}
					<button class="btn primary" onclick={next} disabled={navigating}
						>{index === steps.length - 1 ? 'Done' : 'Next'}</button
					>
				</div>
			</div>
		</div>
	</div>
{/if}

<style>
	.backdrop {
		position: fixed;
		inset: 0;
		z-index: 44;
		background: var(--scrim);
		transition: opacity 0.25s ease;
	}
	/* huge box-shadow spread paints everywhere outside this box, leaving the box itself
	   (sitting right over the real anchor) clear */
	.spotlight {
		position: fixed;
		z-index: 44;
		border-radius: var(--radius-md);
		box-shadow: 0 0 0 9999px rgb(0 0 0 / 0.5);
		outline: 2px solid var(--accent);
		outline-offset: 2px;
		pointer-events: none;
		transition:
			top 0.3s cubic-bezier(0.2, 0.8, 0.2, 1),
			left 0.3s cubic-bezier(0.2, 0.8, 0.2, 1),
			width 0.3s cubic-bezier(0.2, 0.8, 0.2, 1),
			height 0.3s cubic-bezier(0.2, 0.8, 0.2, 1),
			opacity 0.25s ease;
	}
	.off { opacity: 0; }
	.backdrop.off { pointer-events: none; }
	.panel {
		position: fixed;
		z-index: 45;
		width: min(340px, calc(100vw - 24px));
		max-height: calc(100dvh - 24px);
		overflow-y: auto;
		padding: 16px 18px 14px;
		transition:
			top 0.3s cubic-bezier(0.2, 0.8, 0.2, 1),
			left 0.3s cubic-bezier(0.2, 0.8, 0.2, 1),
			opacity 0.2s ease;
	}
	.unplaced { opacity: 0; }
	.topline {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-bottom: 10px;
	}
	.count {
		display: inline-flex;
		font-size: var(--fs-sm);
		font-weight: 600;
		letter-spacing: 0.05em;
		text-transform: uppercase;
		color: var(--text-2);
		white-space: nowrap;
	}
	.bar {
		flex: 1;
		height: 6px;
		background: var(--surface-2);
		border-radius: 999px;
		overflow: hidden;
		border: 1px solid var(--border);
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--accent);
		border-radius: inherit;
		transition: width 0.2s ease;
	}
	h2 { margin: 0; font-size: var(--fs-md); }
	p {
		margin: 8px 0 0;
		color: var(--text-2);
		font-size: var(--fs-base);
		line-height: 1.45;
	}
	.notify-row { margin-top: 12px; }
	.gpa-pick {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		font-size: var(--fs-base);
	}
	.gpa-pick :global(.dd) {
		padding: 6px 10px;
		border-radius: var(--radius-sm);
		background: var(--surface-2);
	}
	.small { font-size: var(--fs-sm); }
	.notice {
		margin: 10px 0 0;
		padding: 9px 12px;
		border-radius: var(--radius-md);
		border: 1px solid var(--warn);
		background: color-mix(in srgb, var(--warn) 14%, var(--surface-2));
		color: var(--text);
		font-size: var(--fs-sm);
		line-height: 1.4;
		/* ring pulses twice after the bounce lands, enough to catch the eye without looping */
		animation: nudge 0.9s ease-out 0.55s 2;
	}
	@keyframes nudge {
		0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--warn) 55%, transparent); }
		100% { box-shadow: 0 0 0 12px color-mix(in srgb, var(--warn) 0%, transparent); }
	}
	:global(:root[data-motion='reduce']) .notice { animation: none; }
	.actions {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 8px;
		margin-top: 14px;
	}
	.steps { display: flex; align-items: center; gap: 8px; }
	.linkbtn { background: none; border: 0; color: var(--text-2); }
	/* the full list is long, so it scrolls inside the panel instead of pushing the buttons off screen */
	.theme-row { margin-top: 12px; }
	.chrome {
		display: flex;
		align-items: center;
		justify-content: center;
		flex: none;
		min-height: 36px;
		touch-action: none;
	}
	.grabber { width: 36px; height: 4px; border-radius: 999px; background: var(--border); }
	.dragging { user-select: none; -webkit-user-select: none; }
	@media (max-width: 760px) {
		.panel {
			display: flex;
			flex-direction: column;
			left: 0 !important;
			right: 0;
			width: auto;
			top: auto !important;
			bottom: 0;
			max-height: min(85dvh, calc(100dvh - 146px));
			padding: 0;
			overflow: hidden;
			border-radius: var(--radius) var(--radius) 0 0;
			border-width: 1px 0 0;
		}
		.panel.lifted { border-radius: var(--radius); }
		.unplaced { transform: translateY(100%); }
		.tbody {
			min-height: 0;
			overflow-y: auto;
			overscroll-behavior: contain;
			padding: 0 18px calc(14px + env(safe-area-inset-bottom, 0px));
		}
		/* the theme step can outgrow the sheet, the buttons stay reachable */
		.actions { position: sticky; bottom: 0; padding-top: 8px; background: var(--surface); }
	}
	.shield { position: fixed; inset: 0; z-index: 44; }
	.bodyswap { display: grid; }
	.bodyswap > p { grid-area: 1 / 1; }
</style>
