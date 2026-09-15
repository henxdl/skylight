<script lang="ts">
	import { page } from '$app/state';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import AdminTabs from '$lib/components/AdminTabs.svelte';
	import { ms } from '$lib/motion';
	import { appPath } from '$lib/site';
	import { app } from '$lib/state.svelte';

	let { children } = $props();
	// hoisted so the tabs stay mounted across usage/feedback switches
	// appPath(), not page.url.pathname: the subdomain url has no /app prefix
	const current = $derived(appPath(page.url).startsWith('/app/admin/feedback') ? 'feedback' : 'usage');
	// usage sits left of feedback in the tab order, so slide content in from whichever side it moved toward
	const order = { usage: 0, feedback: 1 } as const;
</script>

<div class="wrap">
	{#if app.features.admin}<AdminTabs {current} />{/if}
	{#key current}
		<!-- local, or it also plays when the whole admin page fades in and the two animations fight -->
		<div in:fly|local={{ x: (order[current] === 0 ? -1 : 1) * 18, duration: ms(220), easing: cubicOut }}>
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
