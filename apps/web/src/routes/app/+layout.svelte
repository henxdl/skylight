<script lang="ts">
	import { onMount } from 'svelte';
	import { app } from '$lib/state.svelte';

	let { children } = $props();
	onMount(() => app.load());
</script>

<nav>
	<a href="/app">Dashboard</a>
	<a href="/app/guest">Sign in</a>
</nav>

{@render children()}
