<script lang="ts">
	import { goto } from '$app/navigation';
	import AuthShell from '$lib/components/AuthShell.svelte';
	import Field from '$lib/components/Field.svelte';
	import Progress from '$lib/components/Progress.svelte';
	import { AuthForm } from '$lib/authform.svelte';
	import { loginName } from '@skylight/core';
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
			body: 'Only your password can unlock your data. Checks for new grades while the app is open.'
		},
		{
			id: 2 as const,
			name: 'Background alerts',
			body: 'Also checks every 15 minutes and can notify your phone. Less private, see below.'
		}
	];

	const submit = (e: SubmitEvent) => {
		e.preventDefault();
		skyUser = loginName(skyUser);
		username = loginName(username);
		return form.run(async () => {
			if (password !== confirm) throw new Error('The passwords do not match.');
			form.message = 'Checking your Skyward login…';
			form.progress = 0.1;
			const body = { username: username.trim() || skyUser.trim(), password, tier, skyward: { username: skyUser, password: skyPw } };
			const r = await apiCall<{ user: Account }>('POST', '/app/api/auth/signup', body);
			skyPw = password = confirm = '';
			await app.adoptAccount(r.user);
			await app.suppressTutorialIfAlreadySeen(skyUser);
			void app.beginSync();
			form.done = true;
			await shell.playSuccess(submitBtn);
			await goto(app.landingTab);
		});
	};
</script>

<svelte:head><title>Create account · Skylight</title></svelte:head>

<AuthShell bind:this={shell}>
	<form class="auth-form stagger" onsubmit={submit}>
		<div>
			<h1 class="auth-title">Create your account</h1>
			<p class="auth-sub">Your Skyward login confirms it's you, so there's no email.</p>
		</div>

		<fieldset class="grp" disabled={form.busy}>
			<legend>Skyward login</legend>
			<Field label="Skyward username" bind:value={skyUser} oninput={() => { if (!customName) username = skyUser; }} autocomplete="off" disabled={form.busy} />
			<Field label="Skyward password" type="password" bind:value={skyPw} autocomplete="off" hint="used to confirm it's you, then stored encrypted" disabled={form.busy} />
		</fieldset>

		<fieldset class="grp" disabled={form.busy}>
			<legend>Skylight account</legend>
			<Field label="Skylight username" bind:value={username} autocomplete="off" hint="defaults to your Skyward username" oninput={() => (customName = true)} disabled={form.busy} />
			<Field label="Skylight password" type="password" bind:value={password} autocomplete="new-password" hint="8+ characters" minlength={8} disabled={form.busy} />
			<Field label="Confirm password" type="password" bind:value={confirm} autocomplete="new-password" disabled={form.busy} />
		</fieldset>

		<div class="tiers" role="radiogroup" aria-label="What should Skylight store?">
			{#each tiers as t (t.id)}
				{@const off = t.id === 2 && !app.features.backgroundSync}
				<label class="tier" class:on={tier === t.id} class:off>
					<input type="radio" name="tier" value={t.id} checked={tier === t.id} onchange={() => (tier = t.id)} disabled={form.busy || off} />
					<span><strong>{t.name}</strong>{#if off} <em>(not enabled on this server)</em>{/if}<small>{t.body}</small></span>
				</label>
			{/each}
			{#if tier === 2}
				<div class="trust-note">
					The server keeps its own key so it can sign in without you. If its database and that key both
					leaked, your Skyward login could be read. You can switch back in Settings, which deletes that key.
				</div>
			{/if}
		</div>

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
	.tiers { display: flex; flex-direction: column; gap: 8px; }
	.grp { border: 1px solid var(--border); border-radius: 12px; padding: 10px 14px 14px; margin: 0; display: flex; flex-direction: column; gap: 14px; }
	.grp legend { font-size: 0.75rem; padding: 0 6px; color: var(--text-3); }
	.tier { display: flex; align-items: flex-start; gap: 12px; border: 1px solid var(--border); border-radius: 12px; padding: 12px 14px; cursor: pointer; transition: border-color 0.2s ease, background-color 0.2s ease, transform 0.2s ease; }
	.tier:hover:not(.off) { border-color: var(--text-3); transform: translateX(2px); }
	.tier.on { border-color: var(--text-2); background: var(--surface-2); }
	.tier.off { opacity: 0.5; cursor: default; }
	.tier input { margin-top: 4px; accent-color: var(--accent); }
	.tier strong { display: block; font-size: 0.95rem; }
	.tier em { font-style: normal; color: var(--text-3); font-weight: 400; }
	.tier small { display: block; color: var(--text-3); font-size: 0.78rem; line-height: 1.45; margin-top: 2px; }
	.trust-note {
		border: 1px solid color-mix(in srgb, var(--warn) 45%, var(--border));
		background: color-mix(in srgb, var(--warn) 9%, transparent);
		border-radius: 12px;
		padding: 10px 14px;
		font-size: 0.8rem;
		line-height: 1.5;
		color: var(--text-2);
	}
</style>
