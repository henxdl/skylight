<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	// small centered popup for the class tools, sits over the class sheet and eats its own keys and scrolling
	import { tick, type Snippet } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, scale } from 'svelte/transition';
	import Icon from '$lib/components/Icon.svelte';
	import { ms } from '$lib/motion';

	let { title, onclose, children }: { title: string; onclose: () => void; children: Snippet } = $props();

	let panel = $state<HTMLDivElement | null>(null);
	void tick().then(() => panel?.focus());

	// the sheet underneath closes on escape and on a pull at its top, neither should reach it
	function onkeydown(e: KeyboardEvent) {
		if (e.key !== 'Escape') return;
		e.stopPropagation();
		onclose();
	}
	const stop = (e: Event) => e.stopPropagation();
</script>

<div class="back" aria-hidden="true" onclick={onclose} onwheel={stop} ontouchmove={stop} transition:fade={{ duration: ms(200) }}></div>
<div class="wrap" role="presentation" onwheel={stop} ontouchmove={stop} ontouchstart={stop}>
	<div
		class="panel popup-surface"
		role="dialog"
		aria-modal="true"
		aria-label={title}
		bind:this={panel}
		tabindex="-1"
		{onkeydown}
		transition:scale={{ duration: ms(220), start: 0.94, easing: cubicOut }}
	>
		<div class="head">
			<h2>{title}</h2>
			<button class="close" type="button" onclick={onclose} aria-label="Close"><Icon name="x" size={16} /></button>
		</div>
		{@render children()}
	</div>
</div>

<style>
	.back { position: fixed; inset: 0; z-index: 60; background: var(--scrim); }
	.wrap { position: fixed; inset: 0; z-index: 61; display: grid; place-items: center; padding: 24px; pointer-events: none; }
	/* small dialogs size to their content under one shared cap, only the big sheets get a fixed height */
	.panel { pointer-events: auto; width: min(440px, 100%); max-height: min(85vh, 640px); overflow-y: auto; padding: 18px 20px 20px; }
	.panel:focus-visible { outline: 2px solid var(--text-3); outline-offset: 3px; }
	.head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
	h2 { margin: 0; font-size: 1.05rem; }
	.close { display: grid; place-items: center; flex: none; width: 30px; height: 30px; background: var(--surface-2); border: 1px solid var(--border); border-radius: 999px; color: var(--text-2); cursor: pointer; transition: color 0.2s ease; }
	.close:hover { color: var(--text); }
	/* same phone cap as the bottom sheets */
	@media (max-width: 760px) {
		.panel { max-height: min(85dvh, calc(100dvh - 146px)); }
	}
</style>
