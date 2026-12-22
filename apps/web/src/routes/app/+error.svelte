<script lang="ts">
	import { page } from '$app/state';

	// scoped to /app so the nav and sidebar keep rendering instead of the root error page
	const is404 = $derived(page.status === 404);
</script>

<svelte:head>
	<title>{page.status} · Skylight</title>
</svelte:head>

<section class="card err-card">
	<h1>{is404 ? 'Not found' : 'Something went wrong'}</h1>
	<p class="muted">
		{is404
			? "That page doesn't exist."
			: (page.error?.message ?? 'Try reloading the page.')}
	</p>
	<a class="btn primary" href="/app">Back to the dashboard</a>
</section>

<style>
	.err-card {
		max-width: 440px;
		margin: 40px auto;
		text-align: center;
		display: flex;
		flex-direction: column;
		gap: 10px;
		align-items: center;
	}
	h1 {
		margin: 0;
		font-size: var(--fs-lg);
	}
</style>
