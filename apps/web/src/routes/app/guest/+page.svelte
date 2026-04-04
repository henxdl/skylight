<script lang="ts">
	import { goto } from '$app/navigation';
	import { app } from '$lib/state.svelte';

	let username = $state('');
	let password = $state('');
	let error = $state('');

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		error = '';
		try {
			await app.sync({ username, password });
			await goto('/app');
		} catch (err) {
			error = err instanceof Error ? err.message : 'Sign in failed.';
		}
	}
</script>

<form onsubmit={submit}>
	<label>Username <input bind:value={username} /></label>
	<label>Password <input type="password" bind:value={password} /></label>
	<button>Sign in</button>
	{#if error}<p>{error}</p>{/if}
</form>
