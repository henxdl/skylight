<script lang="ts">
	import { gradeColor } from '$lib/color';
	import { courseGrade, fmtPct } from '$lib/derive';
	import { app } from '$lib/state.svelte';

	// snapshot order isn't stable between syncs, so sort or the list jumps around
	const rows = $derived([...(app.snapshot?.courses ?? [])].sort((a, b) => a.name.localeCompare(b.name)));
</script>

<svelte:head><title>Dashboard · Skylight</title></svelte:head>

<h1>Grades</h1>
<div class="card list">
	{#each rows as c (c.id)}
		{@const g = courseGrade(c, app.period)}
		<a class="row" href="/app/courses/{c.id}">
			<span>{c.name}</span>
			<b class="num" style:color={gradeColor(g)}>{fmtPct(g)}</b>
		</a>
	{/each}
</div>

<style>
	.list { display: flex; flex-direction: column; margin-top: 12px; }
	.row { display: flex; justify-content: space-between; padding: 10px 4px; border-top: 1px solid var(--border); }
	.row:first-child { border-top: 0; }
</style>
