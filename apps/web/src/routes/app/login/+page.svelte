<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { gotoApp } from '$lib/navigate';
	import AuthShell from '$lib/components/AuthShell.svelte';
	import Field from '$lib/components/Field.svelte';
	import { onMount } from 'svelte';
	import { trackLoginFail, trackLoginLeave, trackLoginOk } from '$lib/analytics';
	import { AuthForm, carryLogin, codeOf, takeLogin } from '$lib/authform.svelte';
	import { loginName } from '@skylight/core';
	import { app, apiCall, ApiError, type Account } from '$lib/state.svelte';

	let shell: AuthShell;
	let submitBtn = $state<HTMLButtonElement>();
	const carried = takeLogin();
	let username = $state(carried?.username ?? '');
	let password = $state(carried?.password ?? '');
	const form = new AuthForm();
	const FIELD_OF: Record<string, string> = { 'invalid-credentials': 'password', 'bad-username': 'username' };

	const submit = (e: SubmitEvent) => {
		e.preventDefault();
		const typed = username.trim();
		username = loginName(typed);
		return form.run(async () => {
			const login = (name: string) => apiCall<{ user: Account }>('POST', '/app/api/auth/login', { username: name, password });
			let r: { user: Account };
			try {
				r = await login(username);
			} catch (err) {
				// some old accounts still have an email as username, so retry with exactly what was typed
				if (typed === username || !(err instanceof ApiError) || err.code !== 'invalid-credentials') throw err;
				r = await login(typed);
				username = typed;
			}
			if (r.user.localLogin && !app.hasLocalLogin) app.keepLocalLogin({ username, password });
			password = '';
			await app.adoptAccount(r.user);
			trackLoginOk();
			form.done = true;
			if (!app.snapshot) void app.beginSync();
			await shell.playSuccess(submitBtn);
			await gotoApp(location.hostname, '/app');
		}, (err) => {
			if (codeOf(err) === 'invalid-credentials') trackLoginFail();
			return FIELD_OF[codeOf(err) ?? ''];
		});
	};

	onMount(() => {
		addEventListener('pagehide', trackLoginLeave);
		return () => {
			removeEventListener('pagehide', trackLoginLeave);
			trackLoginLeave();
		};
	});

	let demoBtn = $state<HTMLButtonElement>();
</script>

<svelte:head><title>Sign in · Skylight</title></svelte:head>

<AuthShell bind:this={shell}>
	<form class="auth-form stagger" onsubmit={submit}>
		<div>
			<h1 class="auth-title">Sign in</h1>
		</div>

		<Field label="Skylight username" bind:value={username} autocomplete="username" placeholder="first.last.1" hint="your PISD username, unless you changed it" error={form.errOn('username')} oninput={() => form.clear('username')} disabled={form.busy} />
		<Field label="Password" type="password" bind:value={password} autocomplete="current-password" error={form.errOn('password')} oninput={() => form.clear('password')} disabled={form.busy} />

		<button bind:this={submitBtn} class="btn primary block" type="submit" disabled={form.busy || form.done}>
			{#if form.busy}<span class="spinner"></span> Signing in…{:else}Sign in{/if}
		</button>
		<div class="right"><a class="linkbtn" href="/app/reset">Forgot your password?</a></div>

		<div class="divider">or</div>
		<a class="btn block" href="/app/signup" onclick={() => carryLogin(username.trim(), password)}>Create an account</a>
		<button bind:this={demoBtn} class="btn block" type="button" disabled={form.busy || form.done} onclick={() => shell.tryDemo(demoBtn)}>Try it with sample data</button>
	</form>
</AuthShell>
