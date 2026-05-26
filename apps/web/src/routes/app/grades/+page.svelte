<script lang="ts">
	import { gradeColor } from '$lib/color';
	import { courseGrade, coursePeriod, prettyCourse } from '$lib/derive';
	import { app } from '$lib/state.svelte';

	type View = 's1' | 's2' | 'both';
	let view = $state<View>('s1');
	const cols = $derived(
		view === 's1' ? ['NW1', 'NW2', 'S1'] : view === 's2' ? ['NW3', 'NW4', 'S2'] : ['NW1', 'NW2', 'S1', 'NW3', 'NW4', 'S2']
	);
	const rows = $derived(
		(app.snapshot?.courses ?? [])
			.map((c) => ({ c, period: coursePeriod(app.snapshot!, c) }))
			.sort((a, b) => (a.period ? Number(a.period.split('/')[0]) : 99) - (b.period ? Number(b.period.split('/')[0]) : 99))
	);
</script>

<h1>Grades</h1>
<div class="seg">
	{#each [['s1', 'Sem 1'], ['s2', 'Sem 2'], ['both', 'Both']] as const as [v, label] (v)}
		<button class="btn" class:primary={view === v} onclick={() => (view = v)}>{label}</button>
	{/each}
</div>
<div class="card">
	<table>
		<thead><tr><th>Class</th>{#each cols as c (c)}<th class="r">{c}</th>{/each}</tr></thead>
		<tbody>
			{#each rows as r (r.c.id)}
				<tr>
					<td><a href="/app/courses/{r.c.id}">{prettyCourse(r.c.name)}</a></td>
					{#each cols as c (c)}
						{@const v = courseGrade(r.c, c, app.whatIf[r.c.id])}
						<td class="r num" style:color={gradeColor(v)}>{v == null ? '–' : Math.round(v)}</td>
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>
</div>

<style>
	.seg { display: flex; gap: 6px; margin: 12px 0; }
</style>
