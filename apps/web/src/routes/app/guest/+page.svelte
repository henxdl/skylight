<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { slide } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { ms } from '$lib/motion';
	import { gotoApp } from '$lib/navigate';
	import { onMount } from 'svelte';
	import AuthShell from '$lib/components/AuthShell.svelte';
	import Field from '$lib/components/Field.svelte';
	import Progress from '$lib/components/Progress.svelte';
	import { AuthForm } from '$lib/authform.svelte';
	import { loginName } from '@skylight/core';
	import { app } from '$lib/state.svelte';

	let shell: AuthShell;
	let submitBtn = $state<HTMLButtonElement>();
	let username = $state('');
	let password = $state('');
	const form = new AuthForm();

	onMount(async () => {
		await app.load();
		username = app.lastUsername;
	});

	const submit = (e: SubmitEvent) => {
		e.preventDefault();
		username = loginName(username);
		return form.run(async () => {
			const creds = { username, password };
			// the demo's made-up student, or another student left in this tab, must not be diffed against or reused
			const other = !!app.lastUsername && app.lastUsername.toLowerCase() !== username.toLowerCase();
			if (app.demo || (app.snapshot && other)) app.signOut(false);
			// guests always remember and always check, set before syncing so this sync is diffed against the device copy
			if (!app.remember) app.setRemember(true);
			form.message = 'Signing in to Skyward…';
			// beginSync resolves once skyward accepts the login, the rest of the sync runs behind a skeleton
			await app.beginSync(creds, () => {
				app.lastUsername = username;
				app.holdCredentials(creds);
			});
			// cleared only once skyward took it, a typo or a failed sign-in keeps it so it can be fixed instead of retyped
			password = '';
			// the tutorial tour's guest trigger keys off this call, not the button click
			await app.recordGuestSignIn(username);
			form.done = true;
			await shell.playSuccess(submitBtn);
			await gotoApp(location.hostname, '/app');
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

		<Field label="PISD username" placeholder="first.last.1" bind:value={username} autocomplete="username" disabled={form.busy} />
		<Field label="PISD password" type="password" bind:value={password} autocomplete="current-password" disabled={form.busy} />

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

		<p class="note faint">
			Your grades are kept on this device so you can see what changed, never your password. While this
			tab is open Skylight checks for new grades every 5 minutes, and your password stays in memory until
			you close it.
		</p>
	</form>
</AuthShell>

<style>
	.note { margin: 0; font-size: var(--fs-xs); line-height: 1.5; text-align: center; }
</style>
