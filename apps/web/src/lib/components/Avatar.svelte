<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	let { photo = null, name = '', size = 40 }: { photo?: string | null; name?: string; size?: number } = $props();
	import { app } from '$lib/state.svelte';
	let loaded = $state(false);
	const initial = $derived((name.trim()[0] ?? 'S').toUpperCase());
	// no <img> at all when hidden, so the photo is never fetched or decoded
	const shown = $derived(!!photo && !app.hideAvatar);
</script>

<span class="avatar" style:width="{size}px" style:height="{size}px" style:font-size="{Math.round(size * 0.42)}px" title={name}>
	{#if shown}
		<!-- width/height reserve the box before decode so the browser scales once, not twice -->
		<img
			src={photo}
			alt={name ? `${name}'s photo` : 'Profile photo'}
			width={size}
			height={size}
			decoding="async"
			draggable="false"
			class:loaded
			onload={() => (loaded = true)}
		/>
	{/if}
	{#if !shown || !loaded}<b aria-hidden="true">{initial}</b>{/if}
</span>

<style>
	.avatar { position: relative; display: inline-grid; place-items: center; border-radius: 50%; background: var(--accent); color: var(--accent-text); overflow: hidden; flex: none; line-height: 1; box-shadow: 0 0 0 2px var(--surface), 0 0 0 3px var(--border); }
	/* school photos run tall, crop from the top so it doesn't cut off the face */
	img { position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: cover; object-position: center top; opacity: 0; transition: opacity 0.4s ease; }
	img.loaded { opacity: 1; }
	/* line-height 1 kills half-leading, translateY nudges the cap back to optical center */
	b { font-weight: 700; line-height: 1; transform: translateY(0.04em); user-select: none; }
</style>
