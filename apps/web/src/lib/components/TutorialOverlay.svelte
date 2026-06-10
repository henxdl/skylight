<script lang="ts">
	import { app } from '$lib/state.svelte';

	const steps = [
		{ title: 'Welcome to Skylight', body: 'A quick look around. You can skip this any time.' },
		{ title: 'That is it', body: 'Go take a look at your grades.' }
	];
	let index = $state(0);
	const step = $derived(steps[index]!);
</script>

{#if app.tutorialOpen}
	<div class="card panel" role="dialog" aria-label="Skylight tour">
		<h2>{step.title}</h2>
		<p>{step.body}</p>
		<button class="btn" onclick={() => (index = Math.max(0, index - 1))}>Back</button>
		<button class="btn primary" onclick={() => (index < steps.length - 1 ? index++ : app.markTutorialSeen())}>Next</button>
	</div>
{/if}

<style>
	.panel { position: fixed; bottom: 32px; left: 50%; transform: translateX(-50%); width: min(420px, calc(100vw - 24px)); z-index: 45; }
</style>
