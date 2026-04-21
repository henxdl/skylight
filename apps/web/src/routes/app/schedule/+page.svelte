<script lang="ts">
	import { app } from '$lib/state.svelte';

	const sched = $derived(app.snapshot?.schedule ?? null);
</script>

<h1>Schedule</h1>
{#if !sched}
	<p class="muted">Schedule couldn't be read.</p>
{:else}
	<table>
		<thead><tr><th>Period</th>{#each sched.days as d (d)}<th>Day {d}</th>{/each}</tr></thead>
		<tbody>
			{#each sched.periods as p (p)}
				<tr>
					<td>{p}</td>
					{#each sched.days as d (d)}
						{@const e = sched.entries.find((x) => x.period === p && x.day === d)}
						<td>{#if e}<a href="/app/courses/{app.snapshot?.courses.find((c) => c.name.toUpperCase() === e.course.toUpperCase())?.id}">{e.course}</a> <span class="faint">{e.room}</span>{:else}–{/if}</td>
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>
{/if}
