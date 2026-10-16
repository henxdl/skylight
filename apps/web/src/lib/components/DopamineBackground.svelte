<script lang="ts">
	// dopamine mode's video layer, fixed behind every page and never clickable
	import { fade } from 'svelte/transition';
	import { CLIPS, dopamine } from '$lib/dopamine.svelte';
	import { ms } from '$lib/motion';

	const clip = $derived(CLIPS.find((c) => c.id === dopamine.clip) ?? CLIPS[0]!);
	const src = $derived(clip.src);
	// a missing or unplayable file leaves the normal background instead of a black box
	let failed = $state<string | null>(null);

	// random spot in the first 70% so every start looks different, the rest leaves room before the loop
	function start(e: Event) {
		const v = e.currentTarget as HTMLVideoElement;
		if (Number.isFinite(v.duration)) v.currentTime = Math.random() * v.duration * 0.7;
		// set after metadata, a new src resets playbackRate back to the default
		v.playbackRate = clip.rate ?? 1;
	}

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
				<video {src} class:contain={clip.contain} autoplay muted loop playsinline preload="auto" disablepictureinpicture tabindex="-1" onloadedmetadata={start} onerror={() => (failed = src)} in:fade={{ duration: ms(400) }}></video>
			{/if}
		{/key}
		<i class="dim"></i>
	</div>
{/if}

<style>
	/* bg fills the bars beside a contained clip, body is clear in this mode */
	.dop { position: fixed; inset: 0; z-index: -1; overflow: hidden; pointer-events: none; background: var(--bg); }
	video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
	video.contain { object-fit: contain; }
	/* light theme colour wash, the clear cards need the video to stay calm behind text */
	.dim { position: absolute; inset: 0; background: color-mix(in srgb, var(--bg) 35%, transparent); }
	/* the theme's surfaces, stashed so nav, headers and hovered cards can put them back */
	:global(html[data-dopamine]) { --surface-solid: var(--surface); --surface-2-solid: var(--surface-2); }
	/* glass: surfaces go clear and only the outline stays, tokens so every component follows without edits */
	:global(html[data-dopamine] body) {
		background: transparent;
		--surface: transparent;
		--surface-2: color-mix(in srgb, var(--surface-2-solid) 22%, transparent);
	}
	/* page headers, not the little headers inside cards */
	:global(html[data-dopamine] :is(nav, header:not(.card header), .popup-surface, .card:hover)) {
		--surface: var(--surface-solid);
		--surface-2: var(--surface-2-solid);
	}
	:global(html[data-dopamine] .card) { transition: background-color 0.2s ease, box-shadow 0.2s ease, backdrop-filter 0.2s ease; }
	/* a faint top highlight and a touch of blur read as glass without hiding the video */
	:global(html[data-dopamine] .card:not(:hover)) {
		box-shadow: inset 0 1px 0 color-mix(in srgb, var(--text) 14%, transparent);
		backdrop-filter: blur(2px) saturate(1.2);
	}
	/* the overscroll filler is an opaque fixed layer at the same z-index, it would hide the video */
	:global(html[data-dopamine] body::before) { display: none; }
</style>
