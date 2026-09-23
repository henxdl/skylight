<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { app } from '$lib/state.svelte';
	import { periodLabel, selectablePeriods } from '$lib/derive';
	const options = $derived(app.snapshot ? selectablePeriods(app.snapshot) : []);
</script>

{#if options.length}
	<select bind:value={app.period} aria-label="Grading period" style="width:auto">
		{#each options as p (p)}<option value={p}>{periodLabel(p)}</option>{/each}
	</select>
{:else if app.snapshot}
	<p class="none">No terms have grades yet.</p>
{/if}

<style>
	.none { margin: 0; color: var(--text-2); font-size: 0.85rem; white-space: nowrap; }
</style>
