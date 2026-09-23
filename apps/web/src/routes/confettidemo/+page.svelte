<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	// standalone page for iterating on the tour confetti, not linked, noindex
	import Confetti from '$lib/components/Confetti.svelte';

	let confetti: Confetti;
</script>

<svelte:head>
	<title>Confetti demo · Skylight</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="wrap">
	<h1>Confetti demo</h1>
	<p class="muted">Fires the exact burst used at the end of the tour.</p>
	<button class="btn primary" type="button" onclick={() => confetti?.fire()}>Fire</button>
</div>

<Confetti bind:this={confetti} />

<style>
	.wrap {
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 10px;
		text-align: center;
		padding: 24px;
	}
	h1 {
		margin: 0;
	}
	.btn {
		margin-top: 10px;
		padding: 12px 28px;
		font-size: 1.05rem;
	}
</style>
