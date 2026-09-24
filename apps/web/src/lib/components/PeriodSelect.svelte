<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	// value + onchange make it local to the caller, without them it drives the app-wide period
	import { app } from '$lib/state.svelte';
	import { periodLabel, selectablePeriods } from '$lib/derive';

	let { value, onchange }: { value?: string; onchange?: (next: string) => void } = $props();
	const options = $derived(app.snapshot ? selectablePeriods(app.snapshot) : []);
	const cur = $derived(value ?? app.period);
	function pick(e: Event) {
		const v = (e.currentTarget as HTMLSelectElement).value;
		if (onchange) onchange(v);
		else app.period = v;
	}
</script>

{#if options.length}
	<select value={cur} onchange={pick} aria-label="Grading period" style="width:auto">
		{#each options as p (p)}<option value={p}>{periodLabel(p)}</option>{/each}
	</select>
{:else if app.snapshot}
	<p class="none">No terms have grades yet.</p>
{/if}

<style>
	.none { margin: 0; color: var(--text-2); font-size: 0.85rem; white-space: nowrap; }
</style>
