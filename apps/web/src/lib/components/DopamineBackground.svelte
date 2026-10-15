<script lang="ts">
	// dopamine mode's video layer, fixed behind every page and never clickable
	import { fade } from 'svelte/transition';
	import { CLIPS, dopamine } from '$lib/dopamine.svelte';
	import { ms } from '$lib/motion';

	const src = $derived(CLIPS.find((c) => c.id === dopamine.clip)?.src ?? CLIPS[0]!.src);
	// a missing or unplayable file leaves the normal background instead of a black box
	let failed = $state<string | null>(null);

	// body paints its own background above negative z layers, so it goes clear while this is up
	$effect(() => {
		if (dopamine.on) document.documentElement.setAttribute('data-dopamine', '');
	});
	// cleared only after the fade out, or the opaque body would cover it straight away
	const done = () => !dopamine.on && document.documentElement.removeAttribute('data-dopamine');
</script>

{#if dopamine.on}
	<div class="dop" aria-hidden="true" transition:fade={{ duration: ms(400) }} onoutroend={done}>
		{#key src}
			{#if failed !== src}
				<!-- muted + playsinline is what lets phones autoplay it -->
				<video {src} autoplay muted loop playsinline preload="auto" disablepictureinpicture tabindex="-1" onerror={() => (failed = src)} in:fade={{ duration: ms(400) }}></video>
			{/if}
		{/key}
		<i class="dim"></i>
	</div>
{/if}

<style>
	.dop { position: fixed; inset: 0; z-index: -1; overflow: hidden; pointer-events: none; }
	video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
	/* theme colour wash so text over the video stays readable */
	.dim { position: absolute; inset: 0; background: color-mix(in srgb, var(--bg) 55%, transparent); }
	:global(html[data-dopamine] body) { background: transparent; }
	/* the overscroll filler is an opaque fixed layer at the same z-index, it would hide the video */
	:global(html[data-dopamine] body::before) { display: none; }
</style>
