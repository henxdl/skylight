<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	// popup for the latest release note, fetches its own and marks it seen server-side on close
	import { tick } from 'svelte';
	import { backOut, cubicIn } from 'svelte/easing';
	import { fade } from 'svelte/transition';
	import type { ReleaseView } from '@skylight/core';
	import Icon from '$lib/components/Icon.svelte';
	import { ms } from '$lib/motion';
	import { app, apiCall } from '$lib/state.svelte';

	const fmtDay = (ms: number): string => new Date(ms).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });

	let cur = $state<ReleaseView | null>(null);
	let panel = $state<HTMLDivElement | null>(null);
	let checkedFor: string | null = null;

	// once per sign-in, a guest or signed-out state has nothing to fetch
	$effect(() => {
		const id = app.account?.username ?? null;
		if (!id) {
			checkedFor = null;
			cur = null;
			return;
		}
		if (checkedFor === id) return;
		checkedFor = id;
		apiCall<{ release: ReleaseView | null }>('GET', '/app/api/releases')
			.then((r) => {
				cur = r.release;
				if (cur) void tick().then(() => panel?.focus());
			})
			.catch(() => {
				/* best-effort, it still shows on the next load */
			});
	});

	// the transitions are global, they sit inside {#key} inside {#if} and a local one only plays when its own block changes, so they never ran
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

	function close() {
		if (!cur) return;
		cur = null;
		// fire and forget, if it fails the popup just comes back next load
		apiCall('POST', '/app/api/releases/seen').catch(() => {});
	}
	function onKeydown(e: KeyboardEvent) {
		if (cur && e.key === 'Escape') close();
	}
</script>

<svelte:window onkeydown={onKeydown} />

{#if cur}
	{#key cur.version}
		<div class="popup-backdrop" aria-hidden="true" onclick={close} transition:fade|global={{ duration: ms(240) }}></div>
		<!-- the wrap covers the backdrop, so a click on its own padding is the outside click -->
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -- escape closes it from the window keydown -->
		<div class="wrap" onclick={(e) => e.target === e.currentTarget && close()}>
			<div
				class="panel popup-surface"
				role="dialog"
				aria-modal="true"
				aria-labelledby="rel-title"
				bind:this={panel}
				tabindex="-1"
				in:pop|global
				out:away|global
			>
				<div class="head">
					<span class="badge" aria-hidden="true"><Icon name="message" size={18} /></span>
					<div class="ttl">
						<h2 id="rel-title">{cur.title}</h2>
						<p class="date faint">{fmtDay(cur.createdAt)}</p>
					</div>
					<button class="close" type="button" onclick={close} aria-label="Close"><Icon name="x" size={18} /></button>
				</div>
				<p class="body">{cur.body}</p>
				<div class="actions"><button class="btn primary" type="button" onclick={close}>Close</button></div>
			</div>
		</div>
	{/key}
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
	.head { display: flex; align-items: flex-start; gap: 12px; }
	.badge { display: grid; place-items: center; flex: none; width: 36px; height: 36px; border-radius: 999px; background: var(--surface-2); border: 1px solid var(--border); color: var(--text-2); }
	.ttl { flex: 1; min-width: 0; }
	h2 { margin: 0; font-size: 1.05rem; line-height: 1.3; overflow-wrap: anywhere; }
	.date { margin: 3px 0 0; font-size: var(--fs-xs); }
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
	.body { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.55; }
	/* pinned to the bottom of the fixed-height panel */
	.actions { margin-top: auto; display: flex; justify-content: flex-end; }
	/* same phone cap as the bottom sheets */
	@media (max-width: 760px) {
		.panel { max-height: min(85dvh, calc(100dvh - 146px)); }
	}
</style>
