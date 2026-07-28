<script lang="ts">
	// mounted once in +layout.svelte so it survives every nav the tour itself triggers
	import { tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import Toggle from '$lib/components/Toggle.svelte';
	import { ms } from '$lib/motion';
	import { enablePush, pushSupported } from '$lib/push';
	import { app } from '$lib/state.svelte';

	interface Step {
		title: string;
		body: string;
		anchor?: string;
		path?: string;
		notify?: boolean;
	}

	const firstName = $derived(
		app.snapshot?.profile?.firstName || (app.account?.username ? app.account.username.split(/[.@]/)[0] : '') || 'there'
	);
	const guestMode = $derived(!app.serverMode);
	const isIos = typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent);
	const installedHome =
		typeof matchMedia !== 'undefined' &&
		(matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
	const canPush = $derived(!!(app.account?.tier === 2 && app.features.backgroundSync && app.features.pushPublicKey && pushSupported()));

	const steps = $derived.by<Step[]>(() => {
		const acctWord = guestMode ? 'this device' : 'your account';
		return [
			{
				title: `Hi, ${firstName}`,
				body: "Welcome to Skylight, a cleaner way to see your Skyward grades. This takes about a minute, and you can skip it any time."
			},
			{
				title: 'What this is',
				body: 'Skylight signs in to Skyward for you, reworks your grades from the real assignments behind them, and can tell you the moment something changes.'
			},
			{
				title: 'Get around',
				anchor: 'nav[aria-label="Main"] .links',
				path: '/app',
				body: "Dashboard is the big picture. Grades lists every class and period. GPA runs the ranked-GPA math Skyward doesn't show. Attendance tracks exemption by class section. Activity is everything that's changed."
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
				body: 'Ranked, cumulative and unweighted GPA, worked out the way Plano ISD actually calculates it, including the harder AP/honors weighting.'
			},
			{
				title: guestMode || !canPush ? 'Notifications' : 'Background alerts',
				anchor: '#notifications',
				path: '/app/settings',
				notify: true,
				body:
					guestMode || !canPush
						? "Want a heads-up when something posts? Skylight can show a notification while this tab is open in the background."
						: "Since background alerts are on, Skylight can notify your phone or computer even when it's closed."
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
	let rect = $state<{ top: number; left: number; width: number; height: number } | null>(null);
	let navigating = $state(false);
	let panel = $state<HTMLDivElement | null>(null);
	let opener: HTMLElement | null = null;
	let busy = $state(false);

	const step = $derived(steps[index] ?? steps[0]!); // steps is never empty, this just satisfies ts
	const progress = $derived(Math.round(((index + 1) / steps.length) * 100));

	function measure() {
		if (!step?.anchor) {
			rect = null;
			return;
		}
		const el = document.querySelector(step.anchor);
		if (!el) {
			rect = null;
			return;
		}
		const r = el.getBoundingClientRect();
		const pad = 8;
		rect = { top: r.top - pad, left: r.left - pad, width: r.width + pad * 2, height: r.height + pad * 2 };
	}

	async function goToStep(i: number) {
		const target = steps[i];
		if (!target) return;
		index = i;
		if (target.path && target.path !== page.url.pathname) {
			navigating = true;
			try {
				await goto(target.path);
			} finally {
				navigating = false;
			}
		}
		await tick();
		// give the new page's entrance transition a frame to lay out before measuring
		requestAnimationFrame(() => requestAnimationFrame(measure));
	}

	function next() {
		if (index < steps.length - 1) void goToStep(index + 1);
		else void finish();
	}
	function back() {
		if (index > 0) void goToStep(index - 1);
	}
	async function finish() {
		await app.markTutorialSeen();
		opener?.focus();
		opener = null;
	}

	async function enableNotifications() {
		notifyBusy = true;
		try {
			if (canPush && app.features.pushPublicKey) await enablePush(app.features.pushPublicKey);
			else await app.setDesktopAlerts(true);
		} finally {
			busy = false;
		}
	}

	function onKeydown(e: KeyboardEvent) {
		if (!app.tutorialOpen) return;
		if (e.key === 'Escape') void finish();
		else if (e.key === 'ArrowRight') next();
		else if (e.key === 'ArrowLeft') back();
		else if (e.key === 'Tab' && panel) {
			// keep focus inside the tour, Escape is the way out
			const items = [...panel.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input')];
			const first = items[0];
			const last = items.at(-1);
			if (!first || !last) return;
			if (e.shiftKey && document.activeElement === first) {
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
		opener = document.activeElement as HTMLElement | null;
		index = 0;
		void goToStep(0);
		const onResize = () => measure();
		window.addEventListener('resize', onResize);
		return () => window.removeEventListener('resize', onResize);
	});
</script>

<svelte:window onkeydown={onKeydown} />

{#if app.tutorialOpen}
	{#if rect}
		<div
			class="spotlight"
			aria-hidden="true"
			style:top="{rect.top}px"
			style:left="{rect.left}px"
			style:width="{rect.width}px"
			style:height="{rect.height}px"
		></div>
	{:else}
		<div class="backdrop" aria-hidden="true" in:fade={{ duration: ms(150) }}></div>
	{/if}

	<div
		class="card panel"
		class:centered={!rect}
		role="dialog"
		aria-modal="true"
		aria-label="Skylight tour"
		bind:this={panel}
		tabindex="-1"
		style:top={rect ? `${rect.top + rect.height + 14}px` : undefined}
		style:left={rect ? `${Math.max(12, Math.min(rect.left, (typeof innerWidth !== 'undefined' ? innerWidth : 1200) - 356))}px` : undefined}
		in:fly={{ y: 10, duration: ms(200), easing: cubicOut }}
		out:fade={{ duration: ms(120) }}
	>
		<div class="topline">
			<span class="pill">Tour · {index + 1}/{steps.length}</span>
			<div class="bar"><span style:width="{progress}%"></span></div>
		</div>
		<h2>{step.title}</h2>
		<p>{step.body}</p>

		{#if step.notify}
			<div class="notify-row">
				{#if guestMode || !canPush}
					<Toggle label="Enable notifications" checked={app.desktopAlerts} busy={notifyBusy} onchange={enableNotifications} />
				{:else if isIos && !installedHome}
					<p class="faint small">Add Skylight to your Home Screen first. Open Settings any time to finish this.</p>
				{:else}
					<Toggle label="Enable background alerts" checked={app.pushDevices > 0} busy={notifyBusy} onchange={enableNotifications} />
				{/if}
			</div>
		{/if}

		<div class="actions">
			{#if index > 0}<button class="btn" onclick={back} disabled={navigating}>Back</button>{/if}
			<button class="btn linkbtn" onclick={finish} disabled={navigating}>Skip</button>
			<button class="btn primary" onclick={next} disabled={navigating}>{index === steps.length - 1 ? 'Done' : 'Next'}</button>
		</div>
	</div>
{/if}

<style>
	.backdrop { position: fixed; inset: 0; z-index: 44; background: rgb(0 0 0 / 0.45); }
	/* huge box-shadow spread paints everywhere outside this box, leaving the box itself
	   (sitting right over the real anchor) clear */
	.spotlight {
		position: fixed; z-index: 44; border-radius: 12px;
		box-shadow: 0 0 0 9999px rgb(0 0 0 / 0.5);
		outline: 2px solid var(--accent); outline-offset: 2px;
		pointer-events: none;
		transition: top 0.3s cubic-bezier(0.2, 0.8, 0.2, 1), left 0.3s cubic-bezier(0.2, 0.8, 0.2, 1),
			width 0.3s cubic-bezier(0.2, 0.8, 0.2, 1), height 0.3s cubic-bezier(0.2, 0.8, 0.2, 1);
	}
	.panel {
		position: fixed; z-index: 45; width: min(340px, calc(100vw - 24px)); padding: 16px 18px 14px;
	}
	.panel.centered { left: 50%; bottom: 32px; top: auto; transform: translateX(-50%); width: min(420px, calc(100vw - 24px)); }
	.topline { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
	.pill { display: inline-flex; padding: 4px 8px; border-radius: 999px; background: var(--surface-2); border: 1px solid var(--border); font-size: 0.68rem; letter-spacing: 0.05em; text-transform: uppercase; color: var(--text-2); white-space: nowrap; }
	.bar { flex: 1; height: 6px; background: var(--surface-2); border-radius: 999px; overflow: hidden; border: 1px solid var(--border); }
	.bar span { display: block; height: 100%; background: var(--accent); border-radius: inherit; transition: width 0.2s ease; }
	h2 { margin: 0; font-size: 1.05rem; }
	p { margin: 8px 0 0; color: var(--text-2); font-size: 0.9rem; line-height: 1.45; }
	.notify-row { margin-top: 12px; }
	.small { font-size: 0.8rem; }
	.actions { display: flex; justify-content: flex-end; align-items: center; gap: 8px; margin-top: 14px; }
	.linkbtn { background: none; border: 0; color: var(--text-2); }
	@media (max-width: 700px) {
		.panel:not(.centered) { position: fixed; left: 12px !important; right: 12px; width: auto; top: auto !important; bottom: 84px; }
	}
</style>
