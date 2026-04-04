<script lang="ts">
	import PeriodSelect from '$lib/components/PeriodSelect.svelte';
	import { fmtPct, periodView } from '$lib/derive';
	import { app } from '$lib/state.svelte';

	let { courseId }: { courseId: string } = $props();
	const course = $derived(app.snapshot?.courses.find((c) => c.id === courseId));
	const source = $derived(course?.periods[app.period]);
	const view = $derived(course ? periodView(course, app.period) : null);
</script>

{#if !course || !view}
	<p>Course not found.</p>
{:else}
	<h1>{course.name}</h1>
	<PeriodSelect />
	<p>{fmtPct(view.percent, 2)}</p>
	<table>
		<thead><tr><th>Category</th><th>Points</th><th>Grade</th><th>Counts</th></tr></thead>
		<tbody>
			{#each view.term?.categories ?? [] as c (c.category)}
				<tr>
					<td>{c.category}</td>
					<td>{c.earned ?? '–'} / {c.possible ?? '–'}</td>
					<td>{fmtPct(c.percent)}</td>
					<td>{c.adjustedWeight ?? '–'}</td>
				</tr>
			{/each}
		</tbody>
	</table>
	<ul>
		{#each source?.assignments ?? [] as a (a.id)}
			<li class:nocount={a.noCount}>{a.name}: {a.earned ?? '–'} / {a.possible ?? '–'}</li>
		{/each}
	</ul>
{/if}

<style>
	.nocount { opacity: 0.5; }
</style>
