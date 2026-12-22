<script module lang="ts">
	let seq = 0;
</script>

<script lang="ts">
	// info button with a tooltip, hover or focus on desktop, tap on touch
	import type { Snippet } from 'svelte';
	import { fade } from 'svelte/transition';
	import { ms } from '$lib/motion';
	import Icon from './Icon.svelte';

	let { label = 'More info', children }: { label?: string; children: Snippet } = $props();

	const id = `tip-${++seq}`;
	let hover = $state(false);
	let focus = $state(false);
	let tapped = $state(false);
	let wrap = $state<HTMLSpanElement>();
	const shown = $derived(hover || focus || tapped);

	function onWindowDown(e: PointerEvent) {
		if (tapped && !wrap?.contains(e.target as Node | null)) tapped = false;
	}
</script>

<svelte:window onpointerdown={onWindowDown} />

<span
	class="wrap"
	bind:this={wrap}
	onpointerenter={(e) => (hover = e.pointerType !== 'touch')}
	onpointerleave={() => (hover = false)}
	onkeydown={(e) => {
		if (e.key === 'Escape') tapped = focus = hover = false;
	}}
	role="presentation"
>
	<button
		class="ib"
		type="button"
		aria-label={label}
		aria-describedby={shown ? id : undefined}
		aria-expanded={shown}
		onfocus={() => (focus = true)}
		onblur={() => (focus = false)}
		onclick={() => (tapped = !tapped)}
	>
		<Icon name="info" size={15} />
	</button>
	{#if shown}
		<div class="tip" {id} role="tooltip" transition:fade={{ duration: ms(120) }}>{@render children()}</div>
	{/if}
</span>

<style>
	.wrap { position: relative; display: inline-flex; }
	.ib { display: grid; place-items: center; padding: 4px; margin: -4px; border: 0; border-radius: 999px; background: none; color: var(--text-3); cursor: pointer; transition: color 0.2s ease; }
	.ib:hover, .ib[aria-expanded='true'] { color: var(--text); }
	.ib:focus-visible { outline: 2px solid var(--text-3); outline-offset: 1px; }
	.tip { position: absolute; top: calc(100% + 10px); left: -4px; z-index: 30; width: min(290px, calc(100vw - 32px)); padding: 10px 12px; border-radius: var(--radius-md); background: var(--surface-2); border: 1px solid var(--border); box-shadow: var(--shadow); color: var(--text-2); font-size: var(--fs-sm); font-weight: 400; line-height: 1.4; text-align: left; white-space: normal; }
	.tip :global(p) { margin: 0; }
	.tip :global(p + p) { margin-top: 6px; }
</style>
