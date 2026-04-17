<script lang="ts">
	import { entriesOn, weekdayRotationCode } from '@skylight/core';
	import { app } from '$lib/state.svelte';
	import { prettyCourse } from '$lib/derive';

	const att = $derived(app.snapshot?.attendance ?? null);
	const schedule = $derived(app.snapshot?.schedule ?? null);

	function classFor(date: string, period: string): string | null {
		const day = weekdayRotationCode(date);
		if (!schedule || !day) return null;
		const hit = entriesOn(schedule, day, date).find((e) => e.period === period);
		return hit ? prettyCourse(hit.course) : null;
	}
</script>

<h1>Attendance</h1>
{#if !att}
	<p class="muted">Attendance hasn't been read yet.</p>
{:else}
	<table>
		<thead><tr><th>Date</th><th>Period</th><th>Class</th><th>Code</th></tr></thead>
		<tbody>
			{#each att.days as d (d.id)}
				{#each d.marks as m (m.period)}
					<tr><td>{d.date}</td><td>{m.period}</td><td>{classFor(d.date, m.period) ?? '–'}</td><td>{m.type}</td></tr>
				{/each}
			{/each}
		</tbody>
	</table>
{/if}
