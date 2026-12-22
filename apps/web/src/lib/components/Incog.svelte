<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	// real percent and a seeded decoy stacked in one box, an ancestor marked data-ig + .incog decides which one shows
	import { untrack, type Snippet } from 'svelte';
	import { fade } from 'svelte/transition';
	import { gradeColor } from '$lib/color';
	import { decoyPct } from '$lib/decoy';
	import { ms } from '$lib/motion';
	import { app } from '$lib/state.svelte';

	// has=false means the real value is absent, so no decoy is invented for it
	let {
		seed,
		dp = 1,
		has: real = true,
		boxed = false,
		off = false,
		children
	}: { seed: string; dp?: number; has?: boolean; boxed?: boolean; off?: boolean; children: Snippet } = $props();

	const d = $derived(decoyPct(seed));
	const has = $derived(real && app.decoys !== false);
	// small per-seed stagger, only applied while the toggle is flipping so hover reveals stay instant
	// browsers with view transitions get the toggle's wave instead and skip it (see .incog-wave below)
	const delay = $derived(
		[...seed].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0, 7) % 140
	);
	let swap = $state(false);
	let prev = untrack(() => app.incognito);
	let timer: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		const on = app.incognito;
		if (on === prev) return;
		prev = on;
		swap = true;
		clearTimeout(timer);
		timer = setTimeout(() => (swap = false), ms(700));
		return () => clearTimeout(timer);
	});
</script>

<span class="ig" class:has class:swap style:--ig-d="{delay}ms">
	<span class="rv">{@render children()}</span>
	{#if has}
		{#if boxed}
			<span class="dc boxed" class:off aria-hidden="true" style:color={gradeColor(d)} in:fade={{ delay: ms(300), duration: ms(250) }} out:fade={{ duration: ms(200) }}><span class="bx num"><span class="tx">{d.toFixed(dp)}</span></span><span class="faint">%</span></span>
		{:else}
			<span class="dc" aria-hidden="true" style:color={gradeColor(d)} in:fade={{ duration: ms(200) }} out:fade={{ delay: ms(300), duration: ms(250) }}>{d.toFixed(dp)}%</span>
		{/if}
	{/if}
</span>

<style>
	.ig { position: relative; display: inline-flex; vertical-align: middle; }
	.rv { display: inline-flex; transition: opacity 0.32s ease, filter 0.4s cubic-bezier(0.3, 0.7, 0.3, 1); }
	/* same box as the real value, right aligned like the numbers it replaces */
	.dc { position: absolute; inset: 0; display: flex; align-items: center; justify-content: flex-end; padding-right: var(--ig-pr, 0px); white-space: nowrap; opacity: 0; pointer-events: none; font-variant-numeric: tabular-nums; transition: opacity 0.32s ease, filter 0.4s cubic-bezier(0.3, 0.7, 0.3, 1); }
	.dc.boxed { gap: 4px; padding-right: 0; }
	/* stands in for PctInput's input, keep in sync with it */
	.bx { flex: none; align-self: stretch; display: flex; align-items: center; justify-content: flex-end; width: 72px; padding: 0 8px; overflow: hidden; border-radius: var(--radius-sm); border: 1px solid var(--border); background: var(--surface-2); }
	.dc.off > span { opacity: 0.5; }
	.tx { transition: filter 0.4s cubic-bezier(0.3, 0.7, 0.3, 1); }
	.swap .rv, .swap .dc, .swap .tx { transition-delay: var(--ig-d); }
	/* inside the toggle's wave the snapshot reveal is the animation, figures jump straight to their end state so the front stays crisp */
	:global(html.incog-wave) .rv, :global(html.incog-wave) .dc, :global(html.incog-wave) .tx { transition: none; }
	/* ancestors opt in with data-ig and .incog, hover or focus inside them reveals */
	:global([data-ig].incog:not(:hover):not(:focus-within)) .rv, :global([data-ig].incog:not(:hover):not(:focus-within)) .dc:not(.boxed), :global([data-ig].incog:not(:hover):not(:focus-within)) .tx { filter: blur(var(--ig-blur, 7px)); }
	:global([data-ig].incog:not(:hover):not(:focus-within)) .ig.has .rv { opacity: 0; }
	:global([data-ig].incog:not(:hover):not(:focus-within)) .ig.has .dc { opacity: 1; }
	:global(:root[data-motion='reduce']) .rv, :global(:root[data-motion='reduce']) .dc, :global(:root[data-motion='reduce']) .tx { transition: none; }
</style>
