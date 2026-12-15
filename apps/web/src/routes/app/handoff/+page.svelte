<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { replaceState } from '$app/navigation';
	import { gotoApp } from '$lib/navigate';
	import { app, apiCall, ApiError, errText, type Account } from '$lib/state.svelte';

	const EXPIRED = 'This code expired. Scan a new one on your computer.';

	let code: { id: string; key: string } | null = null;
	let failed = $state('');
	let retry = $state(false);

	async function redeem() {
		if (!code) return;
		failed = '';
		retry = false;
		try {
			const r = await apiCall<{ ok: true; user: Account }>('POST', '/app/api/handoff/redeem', code);
			code = null;
			await app.adoptAccount(r.user);
			if (!app.snapshot) void app.beginSync();
			await gotoApp(location.hostname, '/app#install', { replaceState: true });
		} catch (e) {
			retry = !(e instanceof ApiError) || e.status >= 500;
			failed = e instanceof ApiError && e.status === 400 ? EXPIRED : errText(e, EXPIRED);
		}
	}

	onMount(() => {
		const m = /^#([\w-]{1,64})\.([\w-]{1,64})$/.exec(location.hash);
		// the key must not stay in the address bar or history
		if (location.hash) replaceState(location.pathname + location.search, {});
		if (app.serverMode) return void gotoApp(location.hostname, '/app#install', { replaceState: true });
		if (!m) {
			failed = EXPIRED;
			return;
		}
		code = { id: m[1]!, key: m[2]! };
		void redeem();
	});
</script>

<svelte:head><title>Signing in · Skylight</title></svelte:head>

<main class="wrap">
	<section class="card box" aria-live="polite">
		{#if failed}
			<h1>Couldn't sign you in</h1>
			<p class="muted">{failed}</p>
			<div class="acts">
				{#if retry}<button class="btn primary" type="button" onclick={redeem}>Try again</button>{/if}
				<a class="btn" class:primary={!retry} href="/app/login">Sign in with your password</a>
			</div>
		{:else}
			<span class="spinner big" aria-hidden="true"></span>
			<h1>Signing you in…</h1>
		{/if}
	</section>
</main>

<style>
	.wrap { min-height: 100dvh; display: grid; place-items: center; padding: 24px; }
	.box {
		width: 100%;
		max-width: 400px;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 12px;
		text-align: center;
		padding: 32px 24px;
	}
	h1 { margin: 0; font-size: var(--fs-lg); }
	p { margin: 0; }
	.big { width: 24px; height: 24px; border-width: 2.5px; color: var(--text-2); }
	.acts { display: flex; flex-direction: column; gap: 8px; width: 100%; margin-top: 4px; }
</style>
