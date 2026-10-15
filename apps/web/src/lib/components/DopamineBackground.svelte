<script lang="ts">
	// dopamine mode's video layer, fixed behind every page and never clickable
	import { fade } from 'svelte/transition';
	import { CLIPS, dopamine } from '$lib/dopamine.svelte';
	import { ms } from '$lib/motion';

	const yt = $derived(CLIPS.find((c) => c.id === dopamine.clip)?.yt ?? CLIPS[0]!.yt);
	// playlist=<same id> is what makes a single embed loop
	const src = $derived(
		`https://www.youtube-nocookie.com/embed/${yt}?autoplay=1&mute=1&loop=1&playlist=${yt}&controls=0&playsinline=1&disablekb=1&rel=0`
	);

	// body paints its own background above negative z layers, so it goes clear while this is up
	$effect(() => {
		if (dopamine.on) document.documentElement.setAttribute('data-dopamine', '');
	});
	// cleared only after the fade out, or the opaque body would cover it straight away
	const done = () => !dopamine.on && document.documentElement.removeAttribute('data-dopamine');
</script>

{#if dopamine.on}
	<div class="dop" aria-hidden="true" transition:fade={{ duration: ms(400) }} onoutroend={done}>
		{#key yt}
			<!-- the site is no-referrer, but youtube refuses embeds without one (error 153), so this frame alone sends the origin -->
			<iframe
				{src}
				title="Background video"
				tabindex="-1"
				allow="autoplay; encrypted-media"
				referrerpolicy="strict-origin-when-cross-origin"
				in:fade={{ duration: ms(400) }}
			></iframe>
		{/key}
		<i class="dim"></i>
	</div>
{/if}

<style>
	.dop { position: fixed; inset: 0; z-index: -1; overflow: hidden; pointer-events: none; }
	/* 16:9 cover: whichever side is short gets stretched past the viewport and cropped */
	iframe {
		position: absolute;
		top: 50%;
		left: 50%;
		width: max(100vw, 177.78vh);
		height: max(100vh, 56.25vw);
		transform: translate(-50%, -50%);
		border: 0;
	}
	/* theme colour wash so text over the video stays readable */
	.dim { position: absolute; inset: 0; background: color-mix(in srgb, var(--bg) 55%, transparent); }
	:global(html[data-dopamine] body) { background: transparent; }
	/* the overscroll filler is an opaque fixed layer at the same z-index, it would hide the video */
	:global(html[data-dopamine] body::before) { display: none; }
</style>
