<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	// value + onchange make it local to the caller, without them it drives the app-wide period
	import Select from '$lib/components/Select.svelte';
	import { app } from '$lib/state.svelte';
	import { periodLabel, periodName, selectablePeriods } from '$lib/derive';

	let { value, onchange }: { value?: string; onchange?: (next: string) => void } = $props();
	const options = $derived(app.snapshot ? selectablePeriods(app.snapshot) : []);
	const cur = $derived(value ?? app.period);
	function pick(v: string) {
		if (onchange) onchange(v);
		else app.period = v;
	}
</script>

{#if options.length}
	<Select value={cur} options={options.map((p) => ({ value: p, label: /^S\d$/.test(p) ? periodName(p) : periodLabel(p) }))} label="Grading period" auto onchange={pick} />
{:else if app.snapshot}
	<p class="none">No terms have grades yet.</p>
{/if}

<style>
	.none { margin: 0; color: var(--text-2); font-size: var(--fs-sm); white-space: nowrap; }
</style>
