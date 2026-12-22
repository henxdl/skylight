<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script module lang="ts">
	let seq = 0;
</script>

<script lang="ts">
	// add form for a class skyward doesn't list, opened from the gpa and grades pages
	import { MAX_ADDED, MAX_ADDED_LABEL } from '@skylight/core';
	import Select from '$lib/components/Select.svelte';
	import ToolPopup from '$lib/components/ToolPopup.svelte';
	import { readGrade, type ExtraLevel } from '$lib/derive';
	import { app } from '$lib/state.svelte';
	import { showToast } from '$lib/toast.svelte';

	const LEVEL_OPTS = [
		{ value: 'regular', label: 'Regular' },
		{ value: 'honors', label: 'Honors' },
		{ value: 'ap', label: 'AP' }
	];
	const id = `addc-${++seq}`;
	const pre = app.addOpen ?? { label: '', level: 'regular' as ExtraLevel };

	let label = $state(pre.label);
	let level = $state<ExtraLevel>(pre.level);
	let s1 = $state('');
	let s2 = $state('');
	const g1 = $derived(readGrade(s1));
	const g2 = $derived(readGrade(s2));
	const full = $derived(app.added.length >= MAX_ADDED);
	const ok = $derived(g1 !== undefined && g2 !== undefined && !full);
	const pct = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)}%`;

	function dual() {
		level = 'ap';
		if (!label.trim()) label = 'Dual credit';
	}

	function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!ok) return;
		const name = label.trim();
		app.addCourse({ label: name, level, S1: g1 ?? null, S2: g2 ?? null });
		app.closeAddClass();
		showToast(`Added ${name || 'your class'}.`);
	}
</script>

{#snippet grade(sem: string, key: string, raw: string, v: number | null | undefined, set: (next: string) => void)}
	<div class="fld">
		<label for="{id}-{key}">{sem} grade</label>
		<div class="gline">
			<input id="{id}-{key}" class="gin num" type="text" inputmode="decimal" maxlength="6" autocomplete="off" placeholder="95 or A" aria-invalid={v === undefined} aria-describedby="{id}-{key}-out" value={raw} oninput={(e) => set(e.currentTarget.value)} />
			<span id="{id}-{key}-out" class="out" class:bad={v === undefined} aria-live="polite"
				>{#if v === undefined}Type a percent or a letter{:else if v != null}{pct(v)}{/if}</span
			>
		</div>
	</div>
{/snippet}

<ToolPopup title="Add a class" onclose={() => app.closeAddClass()}>
	<form class="form" onsubmit={submit} novalidate>
		<p class="lede muted">For a class Skyward doesn't list, like dual credit graded in Canvas. It counts toward your GPA.</p>
		<button class="btn preset" type="button" onclick={dual}>Dual credit</button>
		<div class="fld">
			<label for="{id}-name">Name</label>
			<input id="{id}-name" class="tin" type="text" maxlength={MAX_ADDED_LABEL} autocomplete="off" placeholder="English 1301" bind:value={label} />
		</div>
		<div class="fld">
			<span class="lab" aria-hidden="true">Level</span>
			<Select value={level} options={LEVEL_OPTS} label="Level" onchange={(v) => (level = v as ExtraLevel)} />
		</div>
		{@render grade('Sem 1', 's1', s1, g1, (v) => (s1 = v))}
		{@render grade('Sem 2', 's2', s2, g2, (v) => (s2 = v))}
		{#if full}<p class="bad small" role="status">You can add up to {MAX_ADDED} classes. Remove one to add another.</p>{/if}
		<div class="acts">
			<button class="btn" type="button" onclick={() => app.closeAddClass()}>Cancel</button>
			<button class="btn primary" type="submit" disabled={!ok}>Add class</button>
		</div>
	</form>
</ToolPopup>

<style>
	.form { display: flex; flex-direction: column; gap: 12px; }
	.lede { margin: 0; font-size: var(--fs-sm); line-height: 1.5; }
	.preset { align-self: flex-start; padding: 6px 14px; border-radius: 999px; }
	.fld { display: flex; flex-direction: column; gap: 6px; }
	.fld label, .lab { font-size: var(--fs-sm); font-weight: 600; color: var(--text-2); }
	.tin, .gin { padding: 9px 11px; border-radius: var(--radius-md); border: 1px solid var(--border); background: var(--surface-2); color: inherit; font: inherit; transition: border-color 0.2s ease; }
	.tin:hover, .gin:hover { border-color: var(--text-3); }
	.tin:focus-visible, .gin:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
	.gin { width: 96px; text-align: right; }
	.gin[aria-invalid='true'] { border-color: var(--bad); }
	.gline { display: flex; align-items: center; gap: 10px; }
	.out { font-size: var(--fs-sm); color: var(--text-2); }
	.bad { color: var(--bad); }
	.small { font-size: var(--fs-sm); margin: 0; }
	.acts { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
	/* ios zooms the page into any focused field under 16px */
	@media (max-width: 760px) { .tin, .gin { font-size: var(--fs-md); } }
</style>
