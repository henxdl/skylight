<script lang="ts">
	import { onMount } from 'svelte';

	let courses = $state<Array<{ id: string; name: string; percent: number | null }>>([]);
	onMount(async () => {
		const r = await fetch('/app/api/grades');
		courses = (await r.json()).courses;
	});
</script>

<h1>Courses</h1>
<ul>
	{#each courses as c (c.id)}
		<li>{c.name}: {c.percent ?? '–'}</li>
	{/each}
</ul>
