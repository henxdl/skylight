<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	// mounted once in +layout.svelte so it survives every nav the tour itself triggers
	import { tick, untrack } from 'svelte';
	import { page } from '$app/state';
	import { gotoApp } from '$lib/navigate';
	import { appPath } from '$lib/site';
	import { bounceOut, cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import Confetti from '$lib/components/Confetti.svelte';
	import ThemePicker from '$lib/components/ThemePicker.svelte';
	import Toggle from '$lib/components/Toggle.svelte';
	import { DEFAULT_GPAS, type DefaultGpa } from '$lib/defaultGpa';
	import { ms } from '$lib/motion';
	import { disablePush, enablePush, pushSupported } from '$lib/push';
	import { app } from '$lib/state.svelte';

	let { root }: { root?: HTMLElement } = $props();

	interface Step {
		title: string;
		body: string;
		anchor?: string;
		path?: string;
		notify?: boolean;
		theme?: boolean;
		whatsNew?: boolean;
		defaultGpa?: boolean;
	}

	const firstName = $derived(
		app.snapshot?.profile?.firstName ||
			(app.account?.username ? app.account.username.split(/[.@]/)[0] : '') ||
			'there'
	);
	const guestMode = $derived(!app.serverMode);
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

	const steps = $derived.by<Step[]>(() => {
		const acctWord = guestMode ? 'this device' : 'your account';
		return [
			{
				title: `Hi, ${firstName}`,
				body: 'Welcome to Skylight, a cleaner way to see your Skyward grades. This takes about a minute, and you can skip it any time.',
				theme: true
			},
			{
				title: 'What this is',
				body: 'Skylight signs in to Skyward for you, reworks your grades from the real assignments behind them, and can tell you the moment something changes.'
			},
			{
				title: 'Get around',
				anchor: 'nav[aria-label="Main"] .links',
				path: '/app',
				body: "Dashboard is the big picture. Grades lists every class and grading period. GPA runs the ranked-GPA math Skyward doesn't show. Attendance tracks exemption by class section. Activity is everything that's changed."
			},
			{
				title: 'Your grades at a glance',
				anchor: '.card.stats',
				path: '/app',
				body: "This week's average and what got graded recently. Any new or changed grade also shows up on Activity first."
			},
			{
				title: 'Every class',
				anchor: '.card.grades',
				path: '/app',
				body: "Tap any class to see the assignment breakdown, or try a 'what-if' score. Nothing here touches Skyward."
			},
			{
				title: 'Your ranked GPA',
				anchor: '.tiles',
				path: '/app/gpa',
				defaultGpa: true,
				body: 'Ranked, cumulative and unweighted GPA, worked out the way Plano ISD actually calculates it, including the harder AP/honors weighting. On a phone, home leads with one of the three - pick which.'
			},
			{
				title: guestMode || !canPush ? 'Notifications' : 'Background alerts',
				anchor: '#notifications',
				// settings only mounts the open menu, so #notifications needs ?s=push
				path: '/app/settings?s=push',
				notify: true,
				body:
					guestMode || !canPush
						? 'Want a heads-up when something posts? Skylight can show a notification while this tab is open in the background.'
						: "Since background alerts are on, Skylight can notify your phone or computer even when it's closed."
			},
			{
				title: "What's new",
				anchor: '#whatsnew',
				// like push above, the row only exists once its submenu (sync) is open
				path: '/app/settings?s=sync',
				whatsNew: true,
				body: 'When you open Skylight, a short popup can list what changed since your last visit. Turn it off here, or any time in Settings.'
			},
			{
				title: 'Settings',
				anchor: 'a[aria-label="Settings"]',
				path: '/app/settings',
				body: `Settings is where your Skyward login, notifications and privacy choices live for ${acctWord}, including replaying this tour.`
			},
			{
				title: "That's Skylight",
				path: '/app',
				body: guestMode
					? 'Go take a look at your grades. Creating an account carries this across devices and unlocks background alerts, whenever you want that.'
					: 'Go take a look at your grades.'
			}
		];
	});

	let index = $state(0);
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
		if (target.path && !here(target.path)) {
			navigating = true;
			try {
				await gotoApp(location.hostname, target.path);
			} finally {
				navigating = false;
			}
		}
		await tick();
		await frame();
		await settle();
		const el = await findAnchor(target.anchor);
		if (id !== runId) return;
		if (el) {
			const r = el.getBoundingClientRect();
			if (r.top < EDGE || r.bottom > innerHeight - EDGE) el.scrollIntoView({ block: 'center' });
		}
		measure();
	}

	function next() {
		if (index < steps.length - 1) void goToStep(index + 1);
		else {
			// only "Done" on the last step celebrates, Skip and Escape also call finish()
			confetti.fire();
			void finish();
		}
	}
	function back() {
		if (index > 0) void goToStep(index - 1);
	}
	async function finish() {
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
							? 'Notifications are blocked. Allow them for this site in your browser settings.'
							: 'Notifications were not enabled.';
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
		if (e.key === 'Escape') void finish();
		else if (e.key === 'ArrowRight') next();
		else if (e.key === 'ArrowLeft') back();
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

	$effect(() => {
		if (!app.tutorialOpen) return;
		// only opening should start the tour; reading steps or page state here would reset it on every sync
		untrack(() => {
			opener = document.activeElement as HTMLElement | null;
			index = 0;
			placed = false;
			panel?.focus({ preventScroll: true });
			void goToStep(0);
		});
		window.addEventListener('resize', scheduleMeasure);
		window.addEventListener('scroll', scheduleMeasure, { passive: true, capture: true });
		return () => {
			window.removeEventListener('resize', scheduleMeasure);
			window.removeEventListener('scroll', scheduleMeasure, { capture: true });
			cancelAnimationFrame(raf);
		};
	});

	// declared after the open effect so the opener is captured before the app goes inert
	$effect(() => {
		if (!app.tutorialOpen || !root) return;
		const appRoot = root;
		appRoot.inert = true;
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
		role="dialog"
		aria-modal="true"
		aria-label="Skylight tour"
		bind:this={panel}
		tabindex="-1"
		style:top="{card.top}px"
		style:left="{card.left}px"
		in:fly={{ y: 10, duration: ms(200), easing: cubicOut }}
		out:fade={{ duration: ms(120) }}
	>
		<div class="topline">
			<span class="pill">Tour · {index + 1}/{steps.length}</span>
			<div class="bar"><span style:width="{progress}%"></span></div>
		</div>
		<h2>{step.title}</h2>
		<p>{step.body}</p>

		{#if step.theme}
			<div class="theme-row"><ThemePicker /></div>
		{/if}

		{#if step.notify}
			<div class="notify-row">
				{#if guestMode || !canPush}
					<Toggle
						label="Enable notifications"
						checked={app.desktopAlerts}
						busy={busy}
						onchange={toggleNotifications}
					/>
				{:else if isIos && !installedHome}
					<p class="faint small">
						Add Skylight to your Home Screen first. Open Settings any time to finish this.
					</p>
				{:else}
					<Toggle
						label="Enable background alerts"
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
					<select
						value={app.defaultGpa}
						onchange={(e) => app.setDefaultGpa(e.currentTarget.value as DefaultGpa)}
					>
						{#each DEFAULT_GPAS as g (g.id)}
							<option value={g.id}>{g.label}</option>
						{/each}
					</select>
				</label>
			</div>
		{/if}

		<div class="actions">
			<button class="btn linkbtn" onclick={finish} disabled={navigating}>Skip</button>
			<div class="steps">
				{#if index > 0}<button class="btn" onclick={back} disabled={navigating}>Back</button>{/if}
				<button class="btn primary" onclick={next} disabled={navigating}
					>{index === steps.length - 1 ? 'Done' : 'Next'}</button
				>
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
		border-radius: 12px;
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
	.panel {
		position: fixed;
		z-index: 45;
		width: min(340px, calc(100vw - 24px));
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
	.pill {
		display: inline-flex;
		padding: 4px 8px;
		border-radius: 999px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		font-size: 0.68rem;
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
	h2 { margin: 0; font-size: 1.05rem; }
	p {
		margin: 8px 0 0;
		color: var(--text-2);
		font-size: 0.9rem;
		line-height: 1.45;
	}
	.notify-row { margin-top: 12px; }
	.gpa-pick {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		font-size: 0.9rem;
	}
	.gpa-pick select {
		font: inherit;
		padding: 6px 10px;
		border-radius: 8px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
	}
	.small { font-size: 0.8rem; }
	.notice {
		margin: 10px 0 0;
		padding: 9px 12px;
		border-radius: 10px;
		border: 1px solid var(--warn);
		background: color-mix(in srgb, var(--warn) 14%, var(--surface-2));
		color: var(--text);
		font-size: 0.82rem;
		line-height: 1.4;
		/* ring pulses twice after the bounce lands, enough to catch the eye without looping */
		animation: nudge 0.9s ease-out 0.55s 2;
	}
	@keyframes nudge {
		0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--warn) 55%, transparent); }
		100% { box-shadow: 0 0 0 12px color-mix(in srgb, var(--warn) 0%, transparent); }
	}
	@media (prefers-reduced-motion: reduce) {
		.notice { animation: none; }
	}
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
	.theme-row { margin-top: 12px; max-height: min(46vh, 360px); overflow-y: auto; padding: 2px; }
	@media (max-width: 700px) {
		.panel {
			position: fixed;
			left: 12px !important;
			right: 12px;
			width: auto;
			top: auto !important;
			bottom: 84px;
		}
	}
</style>
