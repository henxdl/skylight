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
	/* smoothly glides between points as the hovered index changes, instead of jumping - the g's own
	   fade transition only covers mount/unmount (entering/leaving the chart), this covers every
	   move in between */
	.hoverline { transition: x1 0.12s ease, x2 0.12s ease; }
	.hoverdot { transition: cx 0.12s ease, cy 0.12s ease, fill 0.12s ease; }
</style>
