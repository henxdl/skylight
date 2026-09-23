<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	let { eyebrow, title, lede }: { eyebrow?: string; title: string; lede?: string } = $props();
</script>

<section class="pagehero">
	<div class="glow" aria-hidden="true"></div>
	<div class="wrap">
		{#if eyebrow}<span class="eyebrow rise">{eyebrow}</span>{/if}
		<h1 class="rise">{title}</h1>
		{#if lede}<p class="lede rise">{lede}</p>{/if}
	</div>
</section>

<style>
	.pagehero {
		position: relative;
		overflow: clip;
		padding: clamp(40px, 7vw, 82px) 0 clamp(28px, 4vw, 44px);
	}
	.glow {
		position: absolute;
		inset: -80% -10% auto;
		height: 190%;
		pointer-events: none;
		background: radial-gradient(
			38% 42% at 24% 62%,
			color-mix(in srgb, var(--good) 13%, transparent),
			transparent 70%
		);
		filter: blur(40px);
	}
	.wrap {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	h1 {
		margin: 0;
		max-width: 20ch;
		animation-delay: 0.06s;
	}
	.lede {
		animation-delay: 0.14s;
	}
</style>
