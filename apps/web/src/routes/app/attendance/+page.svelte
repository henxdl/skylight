<script lang="ts">
	import { app } from '$lib/state.svelte';

	const att = $derived(app.snapshot?.attendance ?? null);
</script>

<h1>Attendance</h1>
{#if !att}
	<p class="muted">Attendance hasn't been read yet.</p>
{:else}
	<table>
		<thead><tr><th>Date</th><th>Period</th><th>Code</th></tr></thead>
		<tbody>
			{#each att.days as d (d.id)}
				{#each d.marks as m (m.period)}
					<tr><td>{d.date}</td><td>{m.period}</td><td>{m.type}</td></tr>
				{/each}
			{/each}
		</tbody>
	</table>
{/if}
