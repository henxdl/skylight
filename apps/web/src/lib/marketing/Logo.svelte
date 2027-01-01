<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	let { size = 30, animate = false }: { size?: number; animate?: boolean } = $props();
	const id = $props.id();
</script>

<svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" class:animate>
	<defs>
		<linearGradient id="{id}-fill" x1="0" y1="0" x2="1" y2="1">
			<stop class="hi" offset="0" />
			<stop class="lo" offset="1" />
		</linearGradient>
	</defs>
	<rect width="32" height="32" rx="9" fill="url(#{id}-fill)" />
	<path
		d="M11 7.4L23.2 9.8L23.8 24.6L6.2 21.6Z"
		fill="none"
		stroke="var(--accent-text)"
		stroke-width="2.8"
		stroke-linejoin="round"
		pathLength="1"
		class="curve"
	/>
	<path
		d="M16.9 8.6L14.6 23"
		fill="none"
		stroke="var(--accent-text)"
		stroke-width="2.4"
		stroke-linecap="round"
		pathLength="1"
		class="curve bar"
	/>
	<path
		d="M8.9 13.6L23.5 16.3"
		fill="none"
		stroke="var(--accent-text)"
		stroke-width="2.4"
		stroke-linecap="round"
		pathLength="1"
		class="curve bar"
	/>
	<path
		d="M17.4 9.3L22.6 10.3L22.7 15.5L16.7 14.4Z"
		fill="var(--accent-text)"
		stroke="var(--accent-text)"
		stroke-width="1"
		stroke-linejoin="round"
		class="spark"
	/>
</svg>

<style>
	.hi { stop-color: var(--accent-hi, var(--accent)); }
	.lo { stop-color: var(--accent-lo, var(--accent)); }
	/* frame draws first, then the glazing bars, then the pane pops */
	.animate .curve {
		stroke-dasharray: 1;
		stroke-dashoffset: 1;
		animation: draw 0.7s 0.15s cubic-bezier(0.5, 0, 0.2, 1) forwards;
	}
	.animate .bar {
		animation-duration: 0.4s;
		animation-delay: 0.55s;
	}
	.animate .spark {
		transform-origin: 19.9px 12.4px;
		animation: pop 0.5s 0.9s cubic-bezier(0.2, 0.9, 0.3, 1.3) both;
	}
</style>
