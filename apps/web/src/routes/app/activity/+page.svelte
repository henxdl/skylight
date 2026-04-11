<script lang="ts">
	import { app } from '$lib/state.svelte';
	import { fmtDate, fmtPts } from '$lib/derive';

	const graded = $derived(
		(app.snapshot?.courses ?? [])
			.flatMap((c) => Object.values(c.periods).flatMap((p) => p.assignments.map((a) => ({ course: c.name, a }))))
			.filter((x) => x.a.earned != null)
			.sort((x, y) => (y.a.dueDate ?? '').localeCompare(x.a.dueDate ?? ''))
	);
</script>

<h1>Recent activity</h1>
<ul>
	{#each graded as x (x.a.id)}
		<li>{x.course}: {x.a.name} {fmtPts(x.a.earned)}/{fmtPts(x.a.possible)} <span class="muted">{fmtDate(x.a.dueDate)}</span></li>
	{/each}
</ul>
