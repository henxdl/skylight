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
	const current = $derived.by(() => {
		const p = appPath(page.url);
		return p.startsWith('/app/admin/feedback') ? 'feedback' : p.startsWith('/app/admin/releases') ? 'releases' : 'usage';
	});
	// tabs are ordered left to right, so slide content in from whichever side it moved toward
	const order = { usage: 0, feedback: 1, releases: 2 } as const;
	let last = -1;
	const dir = $derived.by(() => {
		const n = order[current];
		const d = n < last ? -1 : 1;
		last = n;
		return d;
	});
</script>

<div class="wrap">
	{#if app.features.admin}<AdminTabs {current} />{/if}
	{#key current}
		<!-- local, or it also plays when the whole admin page fades in and the two animations fight -->
		<div class="view" in:fly|local={{ x: dir * 18, duration: ms(220), easing: cubicOut }}>
			{@render children()}
		</div>
	{/key}
</div>

<style>
	/* fixed to the viewport minus shell/page padding so the page body scrolls on its own, same as the activity page */
	.wrap {
		display: flex;
		flex-direction: column;
		gap: 16px;
		/* 78px less the 40px main no longer pads under it on admin routes */
		height: max(calc(100dvh - 38px), 420px);
		min-height: 0;
		/* only vertically, so the sideways slide between admin tabs isn't cut at the column edge */
		overflow: visible clip;
	}
	/* phones pad 32px under main, not 40 */
	@media (max-width: 760px) {
		.wrap {
			height: max(calc(100dvh - 46px), 420px);
		}
	}
	.view {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 0;
	}
</style>
