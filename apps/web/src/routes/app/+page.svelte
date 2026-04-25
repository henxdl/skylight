<script lang="ts">
	import { gradeColor } from '$lib/color';
	import { courseGrade, coursePeriod, fmtPct, prettyCourse, timeAgo } from '$lib/derive';
	import { app } from '$lib/state.svelte';

	const rows = $derived(
		(app.snapshot?.courses ?? [])
			.map((c) => ({ c, period: coursePeriod(app.snapshot!, c) }))
			.sort((a, b) => (a.period ? Number(a.period.split('/')[0]) : 99) - (b.period ? Number(b.period.split('/')[0]) : 99))
	);
</script>

<svelte:head><title>Dashboard · Skylight</title></svelte:head>

<h1>Grades</h1>
<p class="muted">Last synced {timeAgo(app.snapshot?.fetchedAt ?? '')}</p>
<div class="card list">
	{#each rows as r (r.c.id)}
		{@const g = courseGrade(r.c, app.period)}
		<a class="row" href="/app/courses/{r.c.id}">
			<span class="per">{r.period ?? '·'}</span>
			<span class="name">{prettyCourse(r.c.name)}</span>
			<b class="num" style:color={gradeColor(g)}>{fmtPct(g)}</b>
		</a>
	{:else}
		<p class="muted">No grades yet. Sync again once your teachers have entered some.</p>
	{/each}
</div>

<style>
	.list { display: flex; flex-direction: column; margin-top: 12px; }
	.row { display: flex; align-items: center; gap: 10px; padding: 10px 4px; border-top: 1px solid var(--border); }
	.row:first-child { border-top: 0; }
	.per { width: 26px; text-align: center; color: var(--text-3); }
	.name { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
