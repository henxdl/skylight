<script lang="ts">
	import { goto } from '$app/navigation';
	import AuthShell from '$lib/components/AuthShell.svelte';
	import Field from '$lib/components/Field.svelte';
	import Progress from '$lib/components/Progress.svelte';
	import { AuthForm } from '$lib/authform.svelte';
	import { app, apiCall, type Account } from '$lib/state.svelte';

	let shell: AuthShell;
	let submitBtn = $state<HTMLButtonElement>();
	let username = $state('');
	let customName = $state(false);
	let password = $state('');
	let confirm = $state('');
	let tier = $state<1 | 2>(1);
	let skyUser = $state('');
	let skyPw = $state('');
	const form = new AuthForm();

	const tiers = [
		{
			id: 1 as const,
			name: 'Saved & encrypted',
			body: 'Your Skyward login and grades are encrypted with a key made only from your Skylight password. Nobody, including us, can open that without it. The trade-off: Skylight can only check for changes while you have it open.'
		},
		{
			id: 2 as const,
			name: 'Background alerts',
			body: "Also checks Skyward on a schedule and can alert your phone while you're away. To do that without you signed in, the server keeps a second copy of your key of its own. That is a real trade-off. See below."
		}
	];

	const submit = (e: SubmitEvent) => {
		e.preventDefault();
		return form.run(async () => {
			if (password !== confirm) throw new Error('The passwords do not match.');
			form.message = 'Checking your Skyward login…';
			form.progress = 0.1;
			const body = { username: username || skyUser, password, tier, skyward: { username: skyUser, password: skyPw } };
			skyPw = password = confirm = '';
			const r = await apiCall<{ user: Account }>('POST', '/app/api/auth/signup', body);
			await app.adoptAccount(r.user);
			void app.beginSync();
			form.done = true;
			await shell.playSuccess(submitBtn);
			await goto('/app');
		});
	};
</script>

<svelte:head><title>Create account · Skylight</title></svelte:head>

<AuthShell bind:this={shell}>
	<form class="auth-form stagger" onsubmit={submit}>
		<div>
			<h1 class="auth-title">Create your account</h1>
			<p class="auth-sub">Verified by your Skyward login, so there's no email to confirm.</p>
		</div>

		<Field label="Skyward username" bind:value={skyUser} oninput={() => { if (!customName) username = skyUser; }} autocomplete="off" disabled={form.busy} />
		<Field label="Skyward password" type="password" bind:value={skyPw} autocomplete="off" disabled={form.busy} />
		<Field label="Skylight username" bind:value={username} autocomplete="off" hint="defaults to your Skyward username" oninput={() => (customName = true)} disabled={form.busy} />
		<Field label="Skylight password" type="password" bind:value={password} autocomplete="new-password" hint="10+ characters" minlength={10} disabled={form.busy} />
		<Field label="Confirm password" type="password" bind:value={confirm} autocomplete="new-password" disabled={form.busy} />


		<p class="fine">
			We sign in to Skyward once to confirm it's you.
			It is kept only in encrypted form, as described above.
			Forget your Skylight password later? Signing in to Skyward again lets you reset it.
		</p>

		{#if form.error}<p class="err" role="alert">{form.error}</p>{/if}
		{#if form.busy}<Progress value={form.progress} label={form.message} />{/if}

		<button bind:this={submitBtn} class="btn primary block" type="submit" disabled={form.busy || form.done}>
			{#if form.busy}<span class="spinner"></span> Creating…{:else}Create account{/if}
		</button>

		<div class="divider">or</div>
		<div class="alt-links">
			<a class="btn" href="/app/login">I have an account</a>
			<a class="btn" href="/app/guest">Continue as guest</a>
		</div>
	</form>
</AuthShell>

<style>
</style>
