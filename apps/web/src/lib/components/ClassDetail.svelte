<script lang="ts">
	import { app } from '$lib/state.svelte';

	let { courseId }: { courseId: string } = $props();
	const course = $derived(app.snapshot?.courses.find((c) => c.id === courseId));
	const source = $derived(course?.periods[app.period]);
</script>

{#if !course}
	<p>Course not found.</p>
{:else}
	<h1>{course.name}</h1>
	<ul>
		{#each source?.assignments ?? [] as a (a.id)}
			<li>{a.name}: {a.earned ?? '–'} / {a.possible ?? '–'}</li>
		{/each}
	</ul>
{/if}
