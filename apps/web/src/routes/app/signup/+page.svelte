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
			<p class="auth-sub">Verified by your Skyward login, so there's no email to confirm.</p>
		</div>

		<Field label="Skyward username" bind:value={skyUser} oninput={() => { if (!customName) username = skyUser; }} autocomplete="off" disabled={form.busy} />
		<Field label="Skyward password" type="password" bind:value={skyPw} autocomplete="off" disabled={form.busy} />
		<Field label="Skylight username" bind:value={username} autocomplete="off" hint="defaults to your Skyward username" oninput={() => (customName = true)} disabled={form.busy} />
		<Field label="Skylight password" type="password" bind:value={password} autocomplete="new-password" hint="8+ characters" minlength={8} disabled={form.busy} />
		<Field label="Confirm password" type="password" bind:value={confirm} autocomplete="new-password" disabled={form.busy} />

		<div class="tiers" role="radiogroup" aria-label="What should Skylight store?">
			<p class="tiers-lede">Either way your Skyward login is encrypted. They differ in who can unlock it, and when. Pick one; Skylight keeps them separate on purpose.</p>
			{#each tiers as t (t.id)}
				{@const off = t.id === 2 && !app.features.backgroundSync}
				<label class="tier" class:on={tier === t.id} class:off>
					<input type="radio" name="tier" value={t.id} checked={tier === t.id} onchange={() => (tier = t.id)} disabled={form.busy || off} />
					<span><strong>{t.name}</strong>{#if off} <em>(not enabled on this server)</em>{/if}<small>{t.body}</small></span>
				</label>
			{/each}
			{#if tier === 2}
				<div class="trust-note">
					<strong>Before you pick this:</strong> checking Skyward while you're away means the server has to
					be able to open your login without you present, so it holds a second key that can do that on its
					own. This is why the two options don't mix: Saved &amp; encrypted's whole point is that nothing
					but your password can open your data, and background alerts trades that away. If our database and
					that server key were ever both exposed, a Skyward login could be read from them; with Saved &amp;
					encrypted alone, your password is the only way in, so that risk doesn't exist. You can switch back
					in Settings later, which deletes the extra key.
				</div>
			{/if}
		</div>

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
	.tiers { display: flex; flex-direction: column; gap: 8px; }
	.tiers-lede { margin: 0 0 2px; font-size: 0.8rem; color: var(--text-3); line-height: 1.4; }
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
	.trust-note strong { color: var(--text); }
</style>
