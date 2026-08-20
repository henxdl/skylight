<script lang="ts">
	import { page } from '$app/state';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import AdminTabs from '$lib/components/AdminTabs.svelte';
	import { ms } from '$lib/motion';
	import { app } from '$lib/state.svelte';

	let { children } = $props();
	// hoisted here instead of each page re-rendering its own copy: switching between usage and
	// feedback used to unmount/remount the tabs along with the rest of the page, and each page
	// also gated them behind its own data-load state, so the bar would vanish and pop back in on
	// every switch. one stable instance here never does either.
	const current = $derived(page.url.pathname.startsWith('/app/admin/feedback') ? 'feedback' : 'usage');
	// usage sits left of feedback in the tab order, so slide content in from whichever side it moved toward
	const order = { usage: 0, feedback: 1 } as const;
</script>

<div class="wrap">
	{#if app.features.admin}<AdminTabs {current} />{/if}
	{#key current}
		<div in:fly={{ x: (order[current] === 0 ? -1 : 1) * 18, duration: ms(220), easing: cubicOut }}>
			{@render children()}
		</div>
	{/key}
</div>

<style>
	.wrap {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
</style>
