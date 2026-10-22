<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script module lang="ts">
	const ready = new Set<string>();
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { bezier } from '$lib/marketing/phonePose';
	import { ms } from '$lib/motion';
	import { app } from '$lib/state.svelte';

	let { photo = null, name = '', size = 40 }: { photo?: string | null; name?: string; size?: number } = $props();

	const SETTLE = bezier(0.2, 0.7, 0.2, 1);
	const CACHED_MS = 80;

	const initial = $derived((name.trim()[0] ?? 'S').toUpperCase());
	const want = $derived(photo && !app.hideAvatar ? photo : null);
	let face = $state(untrack(() => (want && ready.has(want) ? want : null)));
	const born = performance.now();
	let quiet = false;

	function settle(_node: Element) {
		if (quiet) {
			quiet = false;
			return { duration: 0 };
		}
		return {
			duration: ms(340),
			easing: SETTLE,
			css: (t: number, u: number) => `opacity: ${t}; transform: scale(${1 + u * 0.1}); filter: blur(${u * size * 0.07}px)`
		};
	}

	$effect(() => {
		const src = want;
		if (!src || ready.has(src)) {
			face = src;
			return;
		}
		let live = true;
		const im = new Image();
		const show = () => {
			ready.add(src);
			if (!live) return;
			quiet = performance.now() - born < CACHED_MS;
			face = src;
		};
		im.src = src;
		im.decode().then(show, () => {
			// decode can reject on an image that did load
			if (im.complete && im.naturalWidth) show();
			else if (live) face = null;
		});
		return () => (live = false);
	});
</script>

<span class="avatar" style:width="{size}px" style:height="{size}px" style:font-size="{Math.round(size * 0.42)}px" title={name}>
	<b class:under={face} aria-hidden="true">{initial}</b>
	{#if face}
		<img
			src={face}
			alt={name ? `${name}'s photo` : 'Profile photo'}
			width={size}
			height={size}
			decoding="sync"
			draggable="false"
			transition:settle
		/>
	{/if}
</span>

<style>
	/* safari drops the circular clip while compositing without isolate */
	.avatar { position: relative; isolation: isolate; display: inline-grid; place-items: center; border-radius: 50%; background: var(--accent); color: var(--accent-text); overflow: hidden; flex: none; line-height: 1; box-shadow: 0 0 0 2px var(--surface), 0 0 0 3px var(--border); }
	/* school photos run tall, crop from the top so it doesn't cut off the face */
	img { position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: cover; object-position: center top; }
	/* line-height 1 kills half-leading, translateY nudges the cap back to optical center */
	b { font-weight: 700; line-height: 1; transform: translateY(0.04em); user-select: none; transition: opacity 0.34s cubic-bezier(0.2, 0.7, 0.2, 1), transform 0.34s cubic-bezier(0.2, 0.7, 0.2, 1); }
	b.under { opacity: 0; transform: translateY(0.04em) scale(0.9); transition-delay: 0.12s; }
	@media (prefers-reduced-motion: reduce) {
		b { transition: none; }
	}
</style>
