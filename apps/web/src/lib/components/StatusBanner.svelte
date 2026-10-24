<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { slide } from 'svelte/transition';
	import { ms } from '$lib/motion';
	import { app, backAround } from '$lib/state.svelte';

	let { noticeOnly = false }: { noticeOnly?: boolean } = $props();

	const down = $derived(!noticeOnly && !app.demo ? app.outage : null);
	const back = $derived(down ? backAround(down.retryAt) : null);
	const notice = $derived(app.demo || (noticeOnly && app.outage) ? '' : app.notice);
</script>

<div role="status" aria-live="polite">
	{#if down || notice}
		<div class="bar" transition:slide={{ duration: ms(200) }}>
			{#if down}
				<p><strong>Skylight is down.</strong> Showing what's already here. Syncing is paused.{back ? ` Back at ${back}.` : ''}</p>
			{/if}
			{#if notice}<p>{notice}</p>{/if}
		</div>
	{/if}
</div>

<style>
	.bar { display: flex; flex-direction: column; gap: 4px; margin-bottom: 12px; padding: 10px 14px; border: 1px solid color-mix(in srgb, var(--warn) 40%, var(--border)); border-radius: var(--radius); background: color-mix(in srgb, var(--warn) 10%, var(--surface)); color: var(--text-2); font-size: var(--fs-sm); }
	p { margin: 0; overflow-wrap: anywhere; }
	strong { color: var(--text); font-weight: 600; }
</style>
