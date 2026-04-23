<script lang="ts">
	import { PLANO_GPA_CONFIG as CFG, computeGpaReport, priorGpaCourses, schoolYearOf } from '@skylight/core';
	import { gradeColor } from '$lib/color';
	import { prettyCourse } from '$lib/derive';
	import { app } from '$lib/state.svelte';

	const history = $derived(app.snapshot?.academicHistory ?? null);
	const report = $derived(
		history ? computeGpaReport([], priorGpaCourses(history, schoolYearOf(new Date().toISOString().slice(0, 10)))) : null
	);
	const g = (n: number | null | undefined) => (n == null ? '–' : String(n));
</script>

<h1>Academic history</h1>
{#if !history}
	<p class="muted">No academic history was read on the last sync.</p>
{:else}
	<p class="muted">Cumulative GPA: {report?.cumulative.finished?.toFixed(3) ?? '–'}</p>
	{#each history.terms as t (t.schoolYear + t.school)}
		<div class="card">
			<h2>{t.schoolYear} <span class="muted">{t.school}</span></h2>
			<table>
				<thead><tr><th>Course</th><th>S1</th><th>S2</th><th>Final</th></tr></thead>
				<tbody>
					{#each t.courses.filter((c) => Object.values(c.grades).some((v) => v != null)) as c, i (c.name + i)}
						<tr>
							<td>{prettyCourse(c.name)}</td>
							<td style:color={gradeColor(c.grades.S1)}>{g(c.grades.S1)}</td>
							<td style:color={gradeColor(c.grades.S2)}>{g(c.grades.S2)}</td>
							<td style:color={gradeColor(c.grades.FIN)}>{g(c.grades.FIN)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/each}
{/if}
