<script module lang="ts">
	// one count per page load, not per mount, the shell can remount without the app being reopened
	let counted = false;
</script>

<script lang="ts">
	// asks about phone notifications a while after the tour was skipped, since the tour's notifications step never got seen
	import { onMount, tick } from 'svelte';
	import { backOut, cubicIn } from 'svelte/easing';
	import { fade } from 'svelte/transition';
	import Icon from '$lib/components/Icon.svelte';
	import { ms } from '$lib/motion';
	import { app } from '$lib/state.svelte';

	const K = {
		skipped: 'skylight:tour-skipped', // written by TutorialOverlay when the tour is skipped
		opens: 'skylight:notify-opens', // app opens since the skip
		asked: 'skylight:notify-asked' // '1' once answered or dismissed, never shown again
	} as const;
	const OPENS = 3;
	const WAIT_MS = 86_400_000;
	// lands after the page and any other popup have settled instead of on top of the first paint
	const DELAY_MS = 4000;
	const RETRY_MS = 3000;

	function read(k: string): string | null {
		try {
			return localStorage.getItem(k);
		} catch {
			return null;
		}
	}
	function write(k: string, v: string) {
		try {
			localStorage.setItem(k, v);
		} catch {
			/* blocked or full, worst case it asks again next load */
		}
	}

	// due once the tour was skipped and either enough opens or a full day went by
	function due(): boolean {
		if (read(K.asked) === '1') return false;
		const at = Number(read(K.skipped));
		if (!at) return false;
		return Number(read(K.opens)) >= OPENS || Date.now() - at >= WAIT_MS;
	}

	onMount(() => {
		if (counted || read(K.asked) === '1' || !read(K.skipped)) return;
		counted = true;
		write(K.opens, String(Number(read(K.opens)) + 1));
	});

	let open = $state(false);
	let panel = $state<HTMLDivElement | null>(null);
	let opener: HTMLElement | null = null;

	const guest = $derived(!app.serverMode);
	// phone alerts need the server's background check, without it there's nothing to point anyone at
	const canPush = $derived(app.features.backgroundSync && !!app.features.pushPublicKey);
	const ready = $derived(
		app.ready && app.meChecked && !!app.snapshot && !app.demo && !app.signingIn && canPush && app.pushDevices === 0
	);

	// another popup or the tour already has the screen, this one waits its turn
	const busy = (): boolean =>
		app.tutorialOpen || app.whatsNewOpen || !!document.querySelector('[role="dialog"][aria-modal="true"]');

	$effect(() => {
		if (!ready || open || !due()) return;
		let t = setTimeout(function check() {
			if (!due()) return;
			if (busy()) {
				t = setTimeout(check, RETRY_MS);
				return;
			}
			opener = document.activeElement as HTMLElement | null;
			open = true;
			void tick().then(() => panel?.focus());
		}, DELAY_MS);
		return () => clearTimeout(t);
	});

	function close() {
		if (!open) return;
		open = false;
		write(K.asked, '1');
		opener?.focus();
		opener = null;
	}
	function onKeydown(e: KeyboardEvent) {
		if (open && e.key === 'Escape') close();
	}

	// same pop as the release alert
	function pop(_node: Element) {
		return {
			duration: ms(380),
			easing: backOut,
			css: (t: number, u: number) => `opacity: ${Math.min(1, t * 2)}; transform: translateY(${u * 22}px) scale(${0.88 + 0.12 * t})`
		};
	}
	function away(_node: Element) {
		return {
			duration: ms(200),
			easing: cubicIn,
			css: (t: number, u: number) => `opacity: ${t}; transform: translateY(${u * 10}px) scale(${0.96 + 0.04 * t})`
		};
	}
</script>

<svelte:window onkeydown={onKeydown} />

{#if open}
	<div class="popup-backdrop" aria-hidden="true" onclick={close} transition:fade={{ duration: ms(240) }}></div>
	<!-- the wrap covers the backdrop, so a click on its own padding is the outside click -->
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -- escape closes it from the window keydown -->
	<div class="wrap" onclick={(e) => e.target === e.currentTarget && close()}>
		<div
			class="panel popup-surface"
			role="dialog"
			aria-modal="true"
			aria-labelledby="ntf-title"
			aria-describedby="ntf-body"
			bind:this={panel}
			tabindex="-1"
			in:pop
			out:away
		>
			<div class="head">
				<span class="badge" aria-hidden="true"><Icon name="bell" size={18} /></span>
				<h2 id="ntf-title">Get new grades on your phone</h2>
				<button class="close" type="button" onclick={close} aria-label="Close"><Icon name="x" size={18} /></button>
			</div>
			<div class="body" id="ntf-body">
				<p>Skylight can notify your phone when a new grade comes in.</p>
				{#if guest}
					<p class="muted">Phone notifications need an account with background alerts. Guest mode keeps nothing on the server to check with.</p>
				{:else}
					<p class="muted">On your phone, add Skylight to your home screen so it installs as an app, then turn on notifications there.</p>
				{/if}
			</div>
			<div class="actions">
				<button class="btn" type="button" onclick={close}>Not now</button>
				{#if guest}
					<a class="btn primary" href="/app/signup" onclick={close}>Create an account</a>
				{:else}
					<a class="btn primary" href="/app/settings#notifications" onclick={close}>Notification settings</a>
				{/if}
			</div>
		</div>
	</div>
{/if}

<style>
	.wrap { position: fixed; inset: 0; z-index: 41; display: grid; place-items: center; padding: 24px; }
	.panel {
		width: min(440px, 100%);
		/* small dialogs size to their content under one shared cap, only the big sheets get a fixed height */
		max-height: min(85vh, 640px);
		display: flex;
		flex-direction: column;
		gap: 14px;
		padding: 20px 22px;
		overflow-y: auto;
	}
	.panel:focus-visible { outline: 2px solid var(--text-3); outline-offset: 3px; }
	.head { display: flex; align-items: center; gap: 12px; }
	.badge { display: grid; place-items: center; flex: none; width: 36px; height: 36px; border-radius: 999px; background: var(--surface-2); border: 1px solid var(--border); color: var(--text-2); }
	h2 { flex: 1; min-width: 0; margin: 0; font-size: 1.05rem; line-height: 1.3; }
	.close {
		display: grid;
		place-items: center;
		flex: none;
		width: 32px;
		height: 32px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: 999px;
		color: var(--text-2);
		cursor: pointer;
		transition: color 0.2s ease;
	}
	.close:hover { color: var(--text); }
	.body { display: flex; flex-direction: column; gap: 8px; }
	.body p { margin: 0; line-height: 1.55; }
	.body .muted { font-size: 0.9rem; }
	/* pinned to the bottom of the fixed-height panel */
	.actions { margin-top: auto; display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; }
	.actions .btn { padding: 8px 14px; font-size: 0.88rem; }
	/* same phone cap as the bottom sheets */
	@media (max-width: 760px) {
		.panel { max-height: min(85dvh, calc(100dvh - 146px)); }
	}
</style>
