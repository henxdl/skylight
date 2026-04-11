<script lang="ts">
	import { app } from '$lib/state.svelte';
	import { fmtDate, fmtPts } from '$lib/derive';

	// first login has no earlier sync to compare with, so cap it to recent work
	const cutoff = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10);

	const graded = $derived(
		(app.snapshot?.courses ?? [])
			.flatMap((c) => Object.values(c.periods).flatMap((p) => p.assignments.map((a) => ({ course: c.name, a }))))
			.filter((x) => x.a.earned != null && (x.a.dueDate ?? '') >= cutoff)
			.sort((x, y) => (y.a.dueDate ?? '').localeCompare(x.a.dueDate ?? ''))
	);
</script>

<h1>Recent activity</h1>
<ul>
	{#each graded as x (x.a.id)}
		<li>{x.course}: {x.a.name} {fmtPts(x.a.earned)}/{fmtPts(x.a.possible)} <span class="muted">{fmtDate(x.a.dueDate)}</span></li>
	{/each}
</ul>
