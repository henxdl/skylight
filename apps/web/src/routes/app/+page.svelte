<script lang="ts">
	import { courseGrade } from '$lib/derive';
	import { app } from '$lib/state.svelte';
</script>

<h1>Courses</h1>
<ul>
	{#each app.snapshot?.courses ?? [] as c (c.id)}
		<li><a href="/app/courses/{c.id}">{c.name}</a>: {courseGrade(c, app.period) ?? '–'}</li>
	{/each}
</ul>
