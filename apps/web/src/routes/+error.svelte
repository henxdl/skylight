<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import Logo from '$lib/marketing/Logo.svelte';
	import { page } from '$app/state';
	import { appHref } from '$lib/site';

	const is404 = $derived(page.status === 404);
	const title = $derived(is404 ? 'That page does not exist' : 'Something went wrong');
</script>

<svelte:head>
	<title>{page.status} · Skylight</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="errpage">
	<div class="inner">
		<a class="brand" href="/" aria-label="Skylight home">
			<Logo size={30} />
			<span>Skylight</span>
		</a>

		<p class="code num">{page.status}</p>
		<h1>{title}</h1>
		<p class="muted">
			{#if is404}
				The link may be out of date, or the address may have a typo in it.
			{:else}
				{page.error?.message ?? 'An unexpected error occurred.'} Try again in a moment.
			{/if}
		</p>

		<div class="acts">
			<a class="btn primary" href="/">Back to the home page</a>
			<a class="btn" href={appHref(page.url.host, '/app/login')}>Open Skylight</a>
		</div>

		<p class="links">
			<a href="/features">Features</a> · <a href="/security">Security</a> ·
			<a href="/faq">FAQ</a> · <a href="/about">About</a>
		</p>
	</div>
</div>

<style>
	.errpage {
		min-height: 100dvh;
		display: grid;
		place-items: center;
		padding: 32px 16px;
		background:
			radial-gradient(
				60% 40% at 50% 0%,
				color-mix(in srgb, var(--text) 7%, transparent),
				transparent 70%
			),
			var(--bg);
	}
	.inner {
		width: min(520px, 100%);
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 14px;
		animation: rise 0.6s cubic-bezier(0.2, 0.7, 0.2, 1) both;
	}
	.brand {
		display: inline-flex;
		align-items: center;
		gap: 10px;
		font-weight: 700;
		font-size: var(--fs-md);
		letter-spacing: -0.02em;
		margin-bottom: 8px;
	}
	.code {
		margin: 0;
		font-size: var(--fs-2xl);
		font-weight: 700;
		letter-spacing: -0.04em;
		line-height: 1;
		color: var(--text-3);
	}
	h1 {
		margin: 0;
		font-size: var(--fs-lg);
		letter-spacing: -0.02em;
	}
	.muted {
		margin: 0;
		max-width: 42ch;
		line-height: 1.55;
	}
	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		justify-content: center;
		margin-top: 6px;
	}
	.links {
		margin: 10px 0 0;
		font-size: var(--fs-sm);
		color: var(--text-3);
	}
	.links a {
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.links a:hover {
		color: var(--text);
	}
</style>
