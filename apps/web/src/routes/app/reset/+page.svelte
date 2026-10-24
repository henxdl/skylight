<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { slide } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { ms } from '$lib/motion';
	import { gotoApp } from '$lib/navigate';
	import AuthShell from '$lib/components/AuthShell.svelte';
	import Field from '$lib/components/Field.svelte';
	import Progress from '$lib/components/Progress.svelte';
	import { AuthForm } from '$lib/authform.svelte';
	import { loginName } from '@skylight/core';
	import { app, apiCall, type Account } from '$lib/state.svelte';

	let shell: AuthShell;
	let submitBtn = $state<HTMLButtonElement>();
	let skyUser = $state('');
	let skyPw = $state('');
	let password = $state('');
	let confirm = $state('');
	const form = new AuthForm();

	const submit = (e: SubmitEvent) => {
		e.preventDefault();
		skyUser = loginName(skyUser);
		return form.run(async () => {
			if (password !== confirm) throw new Error('The passwords do not match.');
			form.message = 'Checking your Skyward login…';
			form.progress = 0.1;
			const body = { skyward: { username: skyUser, password: skyPw }, newPassword: password };
			skyPw = password = confirm = '';
			const r = await apiCall<{ user: Account }>('POST', '/app/api/auth/reset', body);
			await app.adoptAccount(r.user);
			// a reset wipes the stored copy at the lower tier, so reload it from skyward
			if (!app.snapshot) void app.beginSync();
			form.done = true;
			await shell.playSuccess(submitBtn);
			await gotoApp(location.hostname, '/app');
		});
	};
</script>

<svelte:head><title>Reset password · Skylight</title></svelte:head>

<AuthShell bind:this={shell}>
	<form class="auth-form stagger" onsubmit={submit}>
		<div>
			<h1 class="auth-title">Reset your password</h1>
			<p class="auth-sub">Sign in with Skyward to prove it's you, then choose a new password.</p>
		</div>

		<Field label="PISD username" placeholder="first.last.1" bind:value={skyUser} autocomplete="username" disabled={form.busy} />
		<Field label="PISD password" type="password" bind:value={skyPw} autocomplete="current-password" disabled={form.busy} />
		<Field label="New Skylight password" type="password" bind:value={password} autocomplete="new-password" hint="8+ characters" minlength={8} disabled={form.busy} />
		<Field label="Confirm new password" type="password" bind:value={confirm} autocomplete="new-password" disabled={form.busy} />

		<p class="fine">
			If you use Saved &amp; encrypted, your saved grades and activity get reloaded from Skyward, since they were
			locked with your old password.
		</p>

		{#if form.error}<p class="err" role="alert" transition:slide={{ duration: ms(240), easing: cubicOut }}>{form.error}</p>{/if}
		{#if form.busy}<Progress value={form.progress} label={form.message} />{/if}

		<button bind:this={submitBtn} class="btn primary block" type="submit" disabled={form.busy || form.done}>
			{#if form.busy}<span class="spinner"></span> Working…{:else}Reset password{/if}
		</button>
		<div class="right"><a class="linkbtn" href="/app/login">Back to sign in</a></div>
	</form>
</AuthShell>
