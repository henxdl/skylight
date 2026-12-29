<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { gotoApp } from '$lib/navigate';
	import AuthShell from '$lib/components/AuthShell.svelte';
	import Field from '$lib/components/Field.svelte';
	import Progress from '$lib/components/Progress.svelte';
	import { AuthForm, codeOf } from '$lib/authform.svelte';
	import { loginName } from '@skylight/core';
	import { app, apiCall, type Account } from '$lib/state.svelte';

	let shell: AuthShell;
	let skyUser = $state('');
	let skyPw = $state('');
	let password = $state('');
	let confirm = $state('');
	const form = new AuthForm();
	const FIELD_OF: Record<string, string> = {
		'skyward-required': 'skyUser',
		'skyward-domain': 'skyUser',
		'no-account': 'skyUser',
		'skyward-mismatch': 'skyUser',
		'skyward-rejected': 'skyPw',
		'weak-password': 'password'
	};
	const PISD = /@mypisd\.net\s*$/i;

	$effect(() => {
		if (PISD.test(skyUser)) skyUser = loginName(skyUser);
	});

	const submit = (e: SubmitEvent) => {
		e.preventDefault();
		skyUser = loginName(skyUser);
		if (password !== confirm) return form.fail('confirm', 'The passwords do not match.');
		return form.run(async () => {
			form.message = 'Checking your Skyward login…';
			form.progress = 0.1;
			const body = { skyward: { username: skyUser, password: skyPw }, newPassword: password };
			const r = await apiCall<{ user: Account }>('POST', '/app/api/auth/reset', body);
			skyPw = password = confirm = '';
			await app.adoptAccount(r.user);
			// a reset wipes the stored copy at the lower tier, so reload it from skyward
			if (!app.snapshot) void app.beginSync();
			form.done = true;
			await shell.playSuccess();
			await gotoApp(location.hostname, '/app');
		}, (err) => FIELD_OF[codeOf(err) ?? '']);
	};
</script>

<svelte:head><title>Reset password · Skylight</title></svelte:head>

<AuthShell bind:this={shell}>
	<form class="auth-form stagger" onsubmit={submit}>
		<div>
			<h1 class="auth-title">Reset your password</h1>
			<p class="auth-sub">Sign in with Skyward to prove it's you, then choose a new password.</p>
		</div>

		<Field label="PISD username" placeholder="first.last.1" bind:value={skyUser} autocomplete="section-pisd username" error={form.errOn('skyUser')} oninput={() => form.clear('skyUser')} disabled={form.busy} />
		<Field label="PISD password" type="password" bind:value={skyPw} autocomplete="section-pisd current-password" error={form.errOn('skyPw')} oninput={() => form.clear('skyPw')} disabled={form.busy} />
		<Field label="New Skylight password" type="password" bind:value={password} autocomplete="new-password" hint="8+ characters" minlength={8} error={form.errOn('password')} oninput={() => form.clear('password')} disabled={form.busy} />
		<Field label="Confirm new password" type="password" bind:value={confirm} autocomplete="new-password" error={form.errOn('confirm')} oninput={() => form.clear('confirm')} disabled={form.busy} />

		<p class="fine">
			Your saved grades were locked with your old password, so they get reloaded from Skyward and your activity
			history starts over. If push notifications are on, the server key still opens them and nothing is lost.
		</p>
		{#if form.busy}<Progress value={form.progress} label={form.message} />{/if}

		<button class="btn primary block" type="submit" disabled={form.busy || form.done}>
			{#if form.busy}<span class="spinner"></span> Working…{:else}Reset password{/if}
		</button>
		<div class="right"><a class="linkbtn" href="/app/login">Back to sign in</a></div>
	</form>
</AuthShell>
