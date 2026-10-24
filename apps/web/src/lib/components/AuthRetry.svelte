<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	// session check failed on our side, login would say signed out
	import { fade } from 'svelte/transition';
	import { ms } from '$lib/motion';
	import { app, backAround } from '$lib/state.svelte';

	let { ondemo }: { ondemo?: () => void } = $props();

	let busy = $state(false);
	const back = $derived(app.outage ? backAround(app.outage.retryAt) : null);

	async function retry() {
		busy = true;
		try {
			await app.retryAuth();
		} catch {
			/* still unreachable, the button goes live again */
		} finally {
			busy = false;
		}
	}
</script>

<div class="retry" in:fade={{ duration: ms(200) }}>
	{#if app.outage}
		<div class="say" role="status" aria-live="polite">
			<h1>Skylight is down</h1>
			{#if app.outage.reason !== 'db-quota'}<p class="muted">{app.outage.line}</p>{/if}
			{#if back}<p class="muted">Back at {back}.</p>{/if}
			{#if app.outage.reason === 'db-quota'}<p class="muted">Your grades and account are safe.</p>{/if}
			{#if app.notice}<p class="muted">{app.notice}</p>{/if}
		</div>
	{:else}
		<h1>Can't reach Skylight</h1>
		<p class="muted">You're still signed in. Check your connection and try again.</p>
	{/if}
	<button class="btn primary" type="button" disabled={busy} aria-busy={busy} onclick={retry}>
		{#if busy}<span class="spinner" aria-hidden="true"></span>{/if}
		Try again
	</button>
	{#if app.outage && ondemo}
		<button class="btn" type="button" disabled={busy} onclick={ondemo}>Try it with sample data</button>
	{/if}
</div>

<style>
	.retry { display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center; }
	.say { display: flex; flex-direction: column; align-items: center; gap: 6px; }
	h1 { margin: 0; font-size: var(--fs-xl); font-weight: 700; letter-spacing: -0.02em; }
	p { margin: 0 0 6px; max-width: 34ch; }
	.btn { display: inline-flex; align-items: center; gap: 8px; }
	.btn:focus-visible { outline: 2px solid var(--text-2); outline-offset: 2px; }
</style>
