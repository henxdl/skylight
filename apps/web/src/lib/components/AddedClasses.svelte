<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	// the gpa page's popup for classes skyward doesn't list, edited in place
	import { cubicOut } from 'svelte/easing';
	import { slide } from 'svelte/transition';
	import { MAX_ADDED_LABEL } from '@skylight/core';
	import AddClassButton from '$lib/components/AddClassButton.svelte';
	import GradeField from '$lib/components/GradeField.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Incog from '$lib/components/Incog.svelte';
	import Select from '$lib/components/Select.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { emptyDualCredit, prettyCourse, type ExtraLevel } from '$lib/derive';
	import { ms } from '$lib/motion';
	import { app } from '$lib/state.svelte';

	let { onclose }: { onclose: () => void } = $props();

	const LEVEL_OPTS = [
		{ value: 'regular', label: 'Regular' },
		{ value: 'honors', label: 'Honors' },
		{ value: 'ap', label: 'AP' }
	];
	const empty = $derived(app.snapshot ? emptyDualCredit(app.snapshot, app.added) : []);
	const nameOf = (label: string) => label.trim() || 'New class';
</script>

<Sheet {onclose} labelledby="added-popup-title" width="640px" maxh="min(85vh, 720px)" pad="20px 22px" gap="12px" phonePad="4px 16px calc(16px + env(safe-area-inset-bottom, 0px))">
	<header class="phead">
		<h2 id="added-popup-title">Classes not in Skyward</h2>
		<button class="close" type="button" onclick={onclose} aria-label="Close"><Icon name="x" size={18} /></button>
	</header>
	{#each empty as c (c.id)}
		<p class="dc"><span class="dcn">{prettyCourse(c.name)}</span><button class="linkbtn" type="button" onclick={() => app.openAddClass({ label: prettyCourse(c.name), level: 'ap' })}>No grade in Skyward yet. Add it</button></p>
	{/each}
	{#if app.added.length}
		<div class="list">
			{#each app.added as x (x.id)}
				<div class="arow" data-ig class:incog={app.incognito} transition:slide={{ duration: ms(220), easing: cubicOut }}>
					<input class="aname" type="text" maxlength={MAX_ADDED_LABEL} autocomplete="off" placeholder="New class" aria-label="Class name" value={x.label} oninput={(e) => app.editAdded(x.id, { label: e.currentTarget.value })} />
					<span class="lvl"><Select value={x.level} options={LEVEL_OPTS} label="Level for {nameOf(x.label)}" onchange={(v) => app.editAdded(x.id, { level: v as ExtraLevel })} /></span>
					{#each ['S1', 'S2'] as const as sem (sem)}
						<span class="g">
							<span class="faint gl" aria-hidden="true">{sem === 'S1' ? 'Sem 1' : 'Sem 2'}</span>
							<Incog seed="added|{x.id}|{sem}" has={x[sem] != null} boxed><GradeField value={x[sem]} label="{nameOf(x.label)} {sem === 'S1' ? 'semester 1' : 'semester 2'} grade" onchange={(v) => app.editAdded(x.id, sem === 'S1' ? { S1: v } : { S2: v })} /></Incog>
						</span>
					{/each}
					<button class="rm" type="button" aria-label="Remove {nameOf(x.label)}" title="Remove" onclick={() => app.removeAdded(x.id)}><Icon name="x" size={14} /></button>
				</div>
			{/each}
		</div>
	{/if}
	<AddClassButton />
</Sheet>

<style>
	.phead { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex: none; }
	h2 { margin: 0; font-size: var(--fs-lg); line-height: 1.15; letter-spacing: var(--ls-lg); }
	.close { display: grid; place-items: center; flex: none; width: 32px; height: 32px; background: var(--surface-2); border: 1px solid var(--border); border-radius: 999px; color: var(--text-2); cursor: pointer; transition: color 0.2s ease; }
	.close:hover { color: var(--text); }
	.close:focus-visible { outline: 2px solid var(--text-3); outline-offset: 2px; }
	.dc { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; margin: 0; font-size: var(--fs-sm); }
	.dcn { font-weight: 600; }
	.list { display: flex; flex-direction: column; gap: 8px; }
	.arow {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px 12px;
		padding: 10px 12px;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
	}
	.aname { flex: 1 1 160px; min-width: 0; padding: 6px 9px; border-radius: var(--radius-sm); border: 1px solid var(--border); background: var(--surface-2); color: inherit; font: inherit; transition: border-color 0.2s ease; }
	.aname:hover { border-color: var(--text-3); }
	.aname:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
	.lvl { flex: none; width: 112px; }
	.g { display: inline-flex; align-items: center; gap: 6px; }
	.gl { font-size: var(--fs-sm); }
	.rm { display: grid; place-items: center; flex: none; width: 28px; height: 28px; margin-left: auto; padding: 0; border: 1px solid var(--border); border-radius: 999px; background: var(--surface-2); color: var(--text-2); cursor: pointer; transition: color 0.2s ease, border-color 0.2s ease; }
	.rm:hover { color: var(--text); border-color: var(--text-3); }
	.rm:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
	@media (max-width: 760px) {
		h2 { font-size: var(--fs-lg); }
		.close { display: none; }
		/* ios zooms the page into any focused field under 16px */
		.aname { font-size: var(--fs-md); }
	}
</style>
