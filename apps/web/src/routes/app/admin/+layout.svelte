<script lang="ts">
	import { page } from '$app/state';
	import AdminTabs from '$lib/components/AdminTabs.svelte';
	import { app } from '$lib/state.svelte';

	let { children } = $props();
	// hoisted here instead of each page re-rendering its own copy: switching between usage and
	// feedback used to unmount/remount the tabs along with the rest of the page, and each page
	// also gated them behind its own data-load state, so the bar would vanish and pop back in on
	// every switch. one stable instance here never does either.
	const current = $derived(page.url.pathname.startsWith('/app/admin/feedback') ? 'feedback' : 'usage');
</script>

<div class="wrap">
	{#if app.features.admin}<AdminTabs {current} />{/if}
	{@render children()}
</div>

<style>
	.wrap {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
</style>
