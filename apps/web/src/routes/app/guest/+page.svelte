<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { slide } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { ms } from '$lib/motion';
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import AuthShell from '$lib/components/AuthShell.svelte';
	import Field from '$lib/components/Field.svelte';
	import Progress from '$lib/components/Progress.svelte';
	import Toggle from '$lib/components/Toggle.svelte';
	import { AuthForm } from '$lib/authform.svelte';
	import { loginName } from '@skylight/core';
	import { app } from '$lib/state.svelte';

	let shell: AuthShell;
	let submitBtn = $state<HTMLButtonElement>();
	let username = $state('');
	let password = $state('');
	let remember = $state(false);
	let stayIn = $state(false);
	const form = new AuthForm();

	onMount(async () => {
		await app.load();
		username = app.lastUsername;
		remember = app.remember;
	});

	const submit = (e: SubmitEvent) => {
		e.preventDefault();
		username = loginName(username);
		return form.run(async () => {
			const creds = { username, password };
			password = '';
			// set before syncing so this sync is diffed against what the device already remembers
			if (remember !== app.remember) app.setRemember(remember);
			form.message = 'Signing in to Skyward…';
			// beginSync resolves once skyward accepts the login, the rest of the sync runs behind a skeleton
			await app.beginSync(creds, () => {
				app.lastUsername = username;
				if (stayIn) app.holdCredentials(creds);
			});
			// the tutorial tour's guest trigger keys off this call, not the button click
			await app.recordGuestSignIn(username);
			form.done = true;
			await shell.playSuccess(submitBtn);
			await goto('/app');
		});
	};
</script>

<svelte:head><title>Guest · Skylight</title></svelte:head>

<AuthShell bind:this={shell}>
	<form class="auth-form stagger" onsubmit={submit}>
		<div>
			<h1 class="auth-title">Continue as guest</h1>
			<p class="auth-sub">See your grades without an account. Nothing is saved on the server.</p>
		</div>

		<Field label="Skyward username" bind:value={username} autocomplete="username" disabled={form.busy} />
		<Field label="Skyward password" type="password" bind:value={password} autocomplete="current-password" disabled={form.busy} />

		<fieldset disabled={form.busy}>
			<legend>Optional</legend>
			<Toggle label="Remember my last sync on this device" checked={remember} disabled={form.busy} onchange={(v) => (remember = v)}>
				Shows what changed since your last visit. Saves grades on this device, never your password.
			</Toggle>
			<Toggle label="Check for new grades every 15 minutes" checked={stayIn} disabled={form.busy} onchange={(v) => (stayIn = v)}>
				Only while this tab is open. Your password stays in memory until you close it.
			</Toggle>
		</fieldset>

		{#if form.error}<p class="err" role="alert" transition:slide={{ duration: ms(240), easing: cubicOut }}>{form.error}</p>{/if}
		{#if form.busy}<Progress value={form.progress} label={form.message || 'Connecting…'} />{/if}

		<button bind:this={submitBtn} class="btn primary block" type="submit" disabled={form.busy || form.done}>
			{#if form.busy}<span class="spinner"></span> Working…{:else}Continue{/if}
		</button>

		<div class="divider">or</div>
		<div class="alt-links">
			<a class="btn" href="/app/login">Sign in</a>
			<a class="btn" href="/app/signup">Create an account</a>
		</div>
	</form>
</AuthShell>

<style>
	fieldset { border: 1px solid var(--border); border-radius: 12px; padding: 10px 14px 14px; margin: 0; display: flex; flex-direction: column; gap: 14px; }
	legend { font-size: 0.75rem; padding: 0 6px; color: var(--text-3); }
</style>
