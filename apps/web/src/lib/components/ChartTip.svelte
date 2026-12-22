<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	// hover tooltip shared by every chart, x/y come from ChartHover in pixels of the chart's wrapper
	import { backOut } from 'svelte/easing';
	import { fade, scale } from 'svelte/transition';
	import { ms } from '$lib/motion';

	let {
		x,
		y,
		flip = false,
		value,
		label,
		color
	}: { x: number; y: number; flip?: boolean; value: string; label: string; color: string } = $props();
</script>

<div
	class="tip"
	class:flip
	style:left="{x}px"
	style:top="{y}px"
	in:scale={{ duration: ms(220), start: 0.75, easing: backOut }}
	out:fade={{ duration: ms(100) }}
>
	<strong class="num" style:color>{value}</strong>
	<span>{label}</span>
</div>

<style>
	/* left/top are already corrected for letterboxing */
	.tip {
		position: absolute;
		z-index: 1;
		transform: translate(-50%, -100%) translateY(-10px);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1px;
		padding: 5px 9px;
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		border: 1px solid var(--border);
		box-shadow: var(--shadow);
		font-size: var(--fs-sm);
		white-space: nowrap;
		pointer-events: none;
	}
	.tip.flip { transform: translate(-80%, -100%) translateY(-10px); }
	.tip strong { font-weight: 700; font-size: var(--fs-sm); }
	.tip span { color: var(--text-3); font-size: var(--fs-sm); }
</style>
