<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { tick } from 'svelte';
	import { backOut, cubicIn, cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import Avatar from '$lib/components/Avatar.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { readGuestToken } from '$lib/guestToken';
	import { layer } from '$lib/layers';
	import { ms } from '$lib/motion';
	import { gotoApp } from '$lib/navigate';
	import { app } from '$lib/state.svelte';

	let open = $state(false);
	let busy = $state(false);
	let confirming = $state(false);
	let confBtn = $state<HTMLButtonElement | null>(null);
	let wrap = $state<HTMLDivElement | null>(null);
	let btn = $state<HTMLButtonElement | null>(null);
	let pop = $state<HTMLDivElement | null>(null);
	let narrow = $state(typeof matchMedia !== 'undefined' && matchMedia('(max-width: 760px)').matches);

	const profile = $derived(app.snapshot?.profile ?? null);
	const fullName = $derived(profile ? `${profile.firstName} ${profile.lastName}`.trim() : '');
	const name = $derived(fullName || app.account?.username || 'Your account');
	const sub = $derived(app.account ? app.account.username : 'Guest session');
	const n = $derived(app.account ? 4 : 3);
	// guests and device-only accounts keep the only copy in this browser, and signing out erases it
	const outLoss = $derived.by(() => {
		if (app.demo || (app.account && !app.account.noStore)) return null;
		const parts = ['grade history', 'activity', 'what-ifs'];
		if (!app.account && readGuestToken()) parts.push('feedback replies');
		return `Signing out erases your ${parts.slice(0, -1).join(', ')} and ${parts.at(-1)} from this browser.`;
	});

	afterNavigate(() => {
		open = false;
		confirming = false;
	});

	$effect(() => {
		const mq = matchMedia('(max-width: 760px)');
		const onChange = () => (narrow = mq.matches);
		mq.addEventListener('change', onChange);
		return () => mq.removeEventListener('change', onChange);
	});

	function pane(node: HTMLElement, { out = false }: { out?: boolean } = {}) {
		if (!narrow) return out ? fade(node, { duration: ms(120) }) : fly(node, { y: 8, duration: ms(180), easing: cubicOut });
		if (!out && btn) {
			const b = btn.getBoundingClientRect();
			const r = node.getBoundingClientRect();
			node.style.transformOrigin = `${b.left + b.width / 2 - r.left}px ${b.top + b.height / 2 - r.top}px`;
		}
		return {
			duration: ms(out ? 160 : 360),
			easing: out ? cubicIn : backOut,
			css: (t: number, u: number) => `opacity: ${Math.min(1, t * 2)}; transform: translateY(${u * 14}px) scale(${0.92 + t * 0.08})`
		};
	}

	function item(_node: HTMLElement, { i }: { i: number }) {
		if (!narrow) return { duration: 0 };
		return {
			delay: ms(70 + i * 25),
			duration: ms(220),
			easing: cubicOut,
			css: (t: number, u: number) => `opacity: ${t}; transform: translateY(${u * 8}px)`
		};
	}

	async function toggle(e: MouseEvent) {
		open = !open;
		// on touch, focusing here makes mobile safari yank focus back out and trip the focusout close
		if (!open || e.detail !== 0) return;
		await tick();
		pop?.querySelector<HTMLElement>('a, button')?.focus();
	}

	function close(back = false) {
		if (!open) return;
		open = false;
		confirming = false;
		if (back) btn?.focus();
	}

	$effect(() => {
		if (open) return layer(() => close(true));
	});

	function onFocusOut(e: FocusEvent) {
		const nxt = e.relatedTarget as Node | null;
		if (open && nxt && !wrap?.contains(nxt)) close();
	}

	$effect(() => {
		if (!open) return;
		const away = (e: PointerEvent) => {
			if (!wrap?.contains(e.target as Node)) close();
		};
		document.addEventListener('pointerdown', away, true);
		return () => document.removeEventListener('pointerdown', away, true);
	});

	async function askOut() {
		if (!outLoss) return signOut();
		confirming = true;
		await tick();
		confBtn?.focus();
	}

	async function signOut() {
		if (busy) return;
		busy = true;
		try {
			if (app.account) await app.signOutAccount();
			else app.signOut(true);
			open = false;
			await gotoApp(location.hostname, '/app/login');
		} finally {
			busy = false;
		}
	}
</script>

{#if open && narrow}
	<!-- outside .wrap so tapping it reads as an outside press and eats the click -->
	<div class="scrim" aria-hidden="true" in:fade={{ duration: ms(220) }} out:fade={{ duration: ms(160) }}></div>
{/if}

<div class="wrap" bind:this={wrap} onfocusout={onFocusOut}>
	<button
		class="trigger"
		class:open
		type="button"
		bind:this={btn}
		onclick={toggle}
		aria-expanded={open}
		aria-controls="account-menu"
		aria-label="{name}. Account menu"
		title={name}
	>
		<Avatar photo={profile?.photo ?? null} name={name} size={40} />
	</button>

	{#if open}
		<div class="menu-panel popup-surface" id="account-menu" bind:this={pop} in:pane out:pane={{ out: true }}>
			<a class="who" href="/app/settings" onclick={() => close()} in:item|global={{ i: 0 }}>
				<Avatar photo={profile?.photo ?? null} name={name} size={44} />
				<span class="text"><strong>{name}</strong><span class="faint">{sub}</span></span>
			</a>

			<div class="sep" role="separator"></div>

			<a class="row" href="/app/inbox" onclick={() => close()} in:item|global={{ i: 1 }}
				><i class="ic"><Icon name="message" size={18} /></i>Inbox</a
			>
			{#if app.account}
				<a class="row" href="/app/settings#password" onclick={() => close()} in:item|global={{ i: 2 }}
					><i class="ic"><Icon name="lock" size={18} /></i>Change password</a
				>
				<a class="row" href="/app/settings#skyward" onclick={() => close()} in:item|global={{ i: 3 }}
					><i class="ic"><Icon name="refresh" size={18} /></i>Update Skyward login</a
				>
			{:else}
				<a class="row" href="/app/signup" onclick={() => close()} in:item|global={{ i: 2 }}
					><i class="ic"><Icon name="plus" size={18} /></i>Create an account</a
				>
			{/if}
			<a class="row" href="/app/settings" onclick={() => close()} in:item|global={{ i: n }}
				><i class="ic"><Icon name="settings" size={18} /></i>Settings</a
			>
			{#if app.features.admin}
				<a class="row" href="/app/admin" onclick={() => close()} in:item|global={{ i: n + 1 }}
					><i class="ic"><Icon name="shield" size={18} /></i>Usage</a
				>
			{/if}

			<div class="sep" role="separator"></div>

			{#if confirming}
				<div class="conf" role="group" aria-labelledby="out-conf">
					<p id="out-conf">{outLoss}</p>
					<div class="cacts">
						<button class="btn" type="button" onclick={() => (confirming = false)} disabled={busy}>Cancel</button>
						<button class="btn fire" type="button" bind:this={confBtn} onclick={signOut} disabled={busy}
							>{busy ? 'Signing out…' : 'Sign out'}</button
						>
					</div>
				</div>
			{:else}
				<button
					class="row out"
					type="button"
					onclick={askOut}
					disabled={busy}
					in:item|global={{ i: n + (app.features.admin ? 2 : 1) }}
				>
					<span class="slide">
						<i class="oi"><Icon name="arrow" size={16} /></i>
						<span class="ul">{busy ? 'Signing out…' : 'Sign out'}</span>
					</span>
				</button>
			{/if}
		</div>
	{/if}
</div>

<style>
	.wrap { position: relative; display: grid; place-items: center; }

	.trigger {
		display: grid; place-items: center; width: 48px; height: 48px; padding: 0;
		background: none; border: 0; border-radius: 50%; cursor: pointer;
		transition: transform 0.2s ease, background-color 0.2s ease;
	}
	.trigger:hover { transform: scale(1.08); }
	.trigger.open { background: var(--surface-2); }
	.trigger:focus-visible { outline: 2px solid var(--text-3); outline-offset: 2px; }

	/* not .pop bc thats a global keyframe in motion.css and would flash alongside fly/fade */
	.menu-panel {
		position: absolute; z-index: 30; bottom: 0; left: calc(100% + 10px); width: 250px;
		max-height: calc(100dvh - 24px); overflow-y: auto;
		padding: 6px;
	}

	.who { display: flex; align-items: center; gap: 10px; padding: 8px; border-radius: 10px; }
	.who { transition: background-color 0.15s ease; }
	/* a hair of delay coming in so sweeping the pointer across rows doesn't strobe */
	.who:hover { background: var(--surface-2); transition-delay: 35ms; }
	.who .text { display: flex; flex-direction: column; min-width: 0; }
	.who strong { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.who .faint { color: var(--text-3); font-size: 0.78rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

	.sep { height: 1px; margin: 5px 4px; background: var(--border); }

	.row {
		display: flex; align-items: center; gap: 8px; width: 100%; padding: 9px 10px;
		border: 0; border-radius: 10px; background: none; color: var(--text-2);
		font: inherit; text-align: left; cursor: pointer;
		transition: background-color 0.15s ease, color 0.15s ease;
	}
	.row:hover { background: var(--surface-2); color: var(--text); transition-delay: 35ms; }
	.row:focus-visible, .who:focus-visible { outline: 2px solid var(--text-3); outline-offset: -2px; }
	.row:disabled { opacity: 0.55; cursor: default; }

	/* sign out reads as a link, not a menu row: red underline grows in and it nudges right */
	.out, .out:hover { background: none; color: var(--bad); }
	.slide { display: inline-flex; align-items: center; gap: 8px; transition: transform 0.2s ease; }
	.ul { position: relative; }
	.ul::after {
		content: '';
		position: absolute; left: 0; right: 0; bottom: -2px; height: 1.5px;
		background: var(--bad); border-radius: 999px;
		transform: scaleX(0); transform-origin: left;
		transition: transform 0.2s ease;
	}
	.out:hover:not(:disabled) .slide, .out:focus-visible .slide { transform: translateX(4px); }
	.out:hover:not(:disabled) .ul::after, .out:focus-visible .ul::after { transform: scaleX(1); }

	:global(:root[data-motion='reduce']) .row, :global(:root[data-motion='reduce']) .who, :global(:root[data-motion='reduce']) .slide, :global(:root[data-motion='reduce']) .ul::after { transition: none; }

	.conf { padding: 8px 10px; }
	.conf p { margin: 0; font-size: 0.82rem; line-height: 1.45; color: var(--text-2); }
	.cacts { display: flex; justify-content: flex-end; gap: 8px; margin-top: 10px; }
	.btn.fire { background: var(--bad); color: var(--accent-text); border-color: var(--bad); }

	.ic { display: none; }
	.oi { display: contents; }
	.scrim { position: fixed; inset: 0; z-index: 29; background: var(--scrim); opacity: 0.6; }

	@media (max-width: 760px) {
		.trigger { width: 44px; height: 44px; }
		.menu-panel { position: fixed; left: max(16px, env(safe-area-inset-left, 0px)); right: max(16px, env(safe-area-inset-right, 0px)); bottom: calc(74px + env(safe-area-inset-bottom, 0px)); width: auto; max-height: calc(100dvh - 90px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px)); padding: 8px; }
		.who { gap: 12px; padding: 10px; }
		.who strong { font-size: 1rem; }
		.sep { margin: 6px; }
		.row { min-height: 48px; gap: 12px; padding: 0 10px; font-size: 0.95rem; color: var(--text); }
		.row:active:not(:disabled) { background: var(--surface-2); }
		.ic {
			display: grid; place-items: center; flex: none; width: 32px; height: 32px;
			border-radius: 9px; background: var(--surface-2); color: var(--text-2);
		}
		.slide { gap: 12px; }
		.oi { display: grid; place-items: center; width: 32px; height: 32px; }
		.out { color: var(--bad); }
		.out:active:not(:disabled) { background: color-mix(in srgb, var(--bad) 12%, transparent); }
	}
</style>
