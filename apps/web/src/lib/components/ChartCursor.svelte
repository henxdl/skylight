<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	// guide line and dot for the hovered point, goes inside a chart's svg
	import { fade } from 'svelte/transition';
	import { ms } from '$lib/motion';

	let { x, y, top, bottom, color }: { x: number; y: number; top: number; bottom: number; color: string } = $props();
</script>

<g in:fade={{ duration: ms(120) }} out:fade={{ duration: ms(100) }}>
	<line class="hoverline" x1={x} x2={x} y1={top} y2={bottom} stroke="var(--text-3)" stroke-width="1" stroke-dasharray="3 3" />
	<circle class="hoverdot" cx={x} cy={y} r="4.5" fill={color} stroke="var(--surface)" stroke-width="2" />
</g>

<style>
	/* x/y already trail the pointer, a transition would double the lag */
	.hoverdot { transition: fill 0.12s ease; }
</style>
