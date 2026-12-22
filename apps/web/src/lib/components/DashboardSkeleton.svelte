<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import Progress from '$lib/components/Progress.svelte';
	import { rotateStatus } from '$lib/messages';
	import { app } from '$lib/state.svelte';

	// shown in place of the progress bar when the first sync fails, so the page keeps its shape
	let { failed = null }: { failed?: Snippet | null } = $props();

	let status = $state('');
	$effect(() => {
		if (!failed) return rotateStatus((line) => (status = line));
	});
</script>

<div class="sk">
	<!-- one polite line, the rotating flavour text below would re-announce every few seconds -->
	<p class="sr" role="status">{failed ? '' : 'Loading your grades'}</p>
	<header class="rise">
		<i class="skeleton avatar"></i>
		<div class="who">
			<i class="skeleton line big"></i>
			<i class="skeleton line small"></i>
		</div>
	</header>

	<div class="load rise">
		{#if failed}
			{@render failed()}
		{:else}
			<div aria-hidden="true">
				<Progress value={app.loadFraction} label={app.loadText} />
				<p class="flavor faint">{status}</p>
			</div>
		{/if}
	</div>

	<section class="top stagger">
		<div class="card">
			<div class="avgrow"><i class="skeleton big-num"></i><i class="skeleton line small"></i></div>
			<div class="mini"><i class="skeleton block"></i><i class="skeleton block"></i><i class="skeleton block"></i></div>
		</div>
		<div class="card">
			<i class="skeleton line med"></i>
			{#each [0, 1, 2] as i (i)}<div class="newsrow"><i class="skeleton dot"></i><i class="skeleton line wide"></i></div>{/each}
		</div>
	</section>

	<section class="cols stagger">
		<div class="card">
			<i class="skeleton line med"></i>
			{#each [0, 1, 2, 3, 4, 5, 6, 7] as i (i)}
				<div class="grow"><i class="skeleton chip"></i><i class="skeleton line wide"></i><i class="skeleton cell"></i><i class="skeleton cell"></i><i class="skeleton cell"></i><i class="skeleton cell semcell"></i></div>
			{/each}
		</div>
		<aside class="side">
			<div class="card"><i class="skeleton line med"></i><i class="skeleton line wide"></i><i class="skeleton block"></i></div>
			<div class="card"><i class="skeleton line med"></i><i class="skeleton line wide"></i><i class="skeleton line wide"></i></div>
			<div class="card"><i class="skeleton line med"></i><div class="mini"><i class="skeleton block"></i><i class="skeleton block"></i><i class="skeleton block"></i></div></div>
		</aside>
	</section>
</div>

<style>
	.sk { display: flex; flex-direction: column; gap: 14px; }
	.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
	header { display: flex; align-items: center; gap: 14px; }
	.who { display: flex; flex-direction: column; gap: 8px; flex: 1; }
	.load { max-width: 420px; }
	.flavor { margin: 6px 0 0; font-size: var(--fs-sm); text-align: center; animation: fade 0.3s ease both; }
	.top { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 14px; }
	.cols { display: grid; grid-template-columns: minmax(0, 1fr) 330px; gap: 14px; align-items: start; }
	.card { display: flex; flex-direction: column; gap: 12px; }
	.top .card:first-child { padding: 14px 18px; }
	.side { display: flex; flex-direction: column; gap: 14px; }
	.avgrow { display: flex; align-items: center; gap: 12px; }
	.mini { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
	.newsrow, .grow { display: flex; align-items: center; gap: 12px; }
	.grow { padding: 5px 0; }

	i { display: block; }
	.avatar { width: 48px; height: 48px; border-radius: 50%; }
	.line { height: 12px; }
	.line.big { height: 22px; width: min(260px, 60%); }
	.line.small { width: 150px; }
	.line.med { width: 140px; height: 14px; }
	.line.wide { flex: 1; width: 100%; }
	.big-num { height: 34px; width: 140px; border-radius: var(--radius-md); flex: none; }
	.block { height: 34px; }
	.dot { width: 10px; height: 10px; border-radius: 50%; flex: none; }
	.chip { width: 26px; height: 26px; border-radius: var(--radius-sm); flex: none; }
	.cell { width: 56px; height: 14px; flex: none; }
	.semcell { width: 76px; height: 20px; }

	@media (max-width: 1100px) { .top, .cols { grid-template-columns: 1fr; } }
	@media (max-width: 760px) { .cell:nth-of-type(n + 3) { display: none; } }
</style>
