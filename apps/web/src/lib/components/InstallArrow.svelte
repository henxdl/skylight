<script lang="ts">
	import { fade } from 'svelte/transition';
	import Icon from '$lib/components/Icon.svelte';
	import type { ArrowSpot } from '$lib/install';
	import { ms } from '$lib/motion';

	let { spot, z = 43 }: { spot: ArrowSpot; z?: number } = $props();
</script>

<div
	class={['arw', spot.edge]}
	aria-hidden="true"
	data-install-arrow
	style:z-index={z}
	style:left={spot.side === 'left' ? spot.at : null}
	style:right={spot.side === 'right' ? spot.at : null}
	transition:fade={{ duration: ms(200) }}
>
	<span class="dot"><Icon name="arrow" size={22} /></span>
</div>

<style>
	.arw { position: fixed; pointer-events: none; }
	.top { top: calc(10px + env(safe-area-inset-top, 0px)); }
	.bottom { bottom: calc(14px + env(safe-area-inset-bottom, 0px)); }
	.dot {
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		border-radius: 999px;
		background: var(--accent);
		color: var(--accent-text);
		box-shadow: var(--shadow-popup);
	}
	.top .dot { rotate: -90deg; animation: nudge 1.5s cubic-bezier(0.3, 0.7, 0.3, 1) infinite; }
	.bottom .dot { rotate: 90deg; animation: nudge 1.5s cubic-bezier(0.3, 0.7, 0.3, 1) infinite; }
	/* rotated, so +x is toward the browser's toolbar on either edge */
	@keyframes nudge {
		0%, 45%, 100% { transform: translateX(0); }
		20% { transform: translateX(10px); }
		32% { transform: translateX(-2px); }
	}
	:global(:root[data-motion='reduce']) .top .dot, :global(:root[data-motion='reduce']) .bottom .dot { animation: none; }
</style>
