<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { tick } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import Avatar from '$lib/components/Avatar.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { ms } from '$lib/motion';
	import { gotoApp } from '$lib/navigate';
	import { app } from '$lib/state.svelte';

	let open = $state(false);
	let busy = $state(false);
	let wrap = $state<HTMLDivElement | null>(null);
	let btn = $state<HTMLButtonElement | null>(null);
	let pop = $state<HTMLDivElement | null>(null);

	const profile = $derived(app.snapshot?.profile ?? null);
	const fullName = $derived(profile ? `${profile.firstName} ${profile.lastName}`.trim() : '');
	const name = $derived(fullName || app.account?.username || 'Your account');
	const sub = $derived(app.account ? app.account.username : 'Guest session');

	afterNavigate(() => (open = false));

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
		if (back) btn?.focus();
	}

	function onKeydown(e: KeyboardEvent) {
		if (open && e.key === 'Escape') close(true);
	}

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

<svelte:window onkeydown={onKeydown} />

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
		<div
			class="menu-panel popup-surface"
			id="account-menu"
			bind:this={pop}
			in:fly={{ y: 8, duration: ms(180), easing: cubicOut }}
			out:fade={{ duration: ms(120) }}
		>
			<a class="who" href="/app/settings" onclick={() => close()}>
				<Avatar photo={profile?.photo ?? null} name={name} size={44} />
				<span class="text"><strong>{name}</strong><span class="faint">{sub}</span></span>
			</a>

			<div class="sep" role="separator"></div>

			<a class="row" href="/app/inbox" onclick={() => close()}>Inbox</a>
			{#if app.account}
				<a class="row" href="/app/settings#password" onclick={() => close()}>Change password</a>
				<a class="row" href="/app/settings#skyward" onclick={() => close()}>Update Skyward login</a>
			{:else}
				<a class="row" href="/app/signup" onclick={() => close()}>Create an account</a>
			{/if}
			<a class="row" href="/app/settings" onclick={() => close()}>Settings</a>
			{#if app.features.admin}
				<a class="row" href="/app/admin" onclick={() => close()}>Usage</a>
			{/if}

			<div class="sep" role="separator"></div>

			<button class="row out" type="button" onclick={signOut} disabled={busy}>
				<span class="slide">
					<Icon name="arrow" size={16} />
					<span class="ul">{busy ? 'Signing out…' : 'Sign out'}</span>
				</span>
			</button>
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

	@media (max-width: 760px) {
		.trigger { width: 44px; height: 44px; }
		.menu-panel { position: fixed; left: 12px; right: 12px; bottom: 74px; width: auto; max-height: calc(100dvh - 86px); }
	}
</style>
