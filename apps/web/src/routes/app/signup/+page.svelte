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
	let editName = $state(false);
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
			body: 'Only your password can unlock your data. Checks for new grades while the app is open.',
			tag: 'recommended'
		},
		{
			id: 2 as const,
			name: 'Background alerts',
			body: 'Also checks every 15 minutes and can notify your phone, at some cost to privacy.',
			tag: ''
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

		<fieldset class="step" disabled={form.busy}>
			<legend><span class="n">1</span>Your Skyward login</legend>
			<Field label="Skyward username" bind:value={skyUser} oninput={() => { if (!customName) username = skyUser; }} autocomplete="off" disabled={form.busy} />
			<Field label="Skyward password" type="password" bind:value={skyPw} autocomplete="off" disabled={form.busy} />
			<p class="note">Used to sign in to Skyward for you, and stored encrypted.</p>
		</fieldset>

		<fieldset class="step" disabled={form.busy}>
			<legend><span class="n">2</span>Your Skylight sign-in</legend>
			{#if editName}
				<Field label="Skylight username" bind:value={username} autocomplete="off" oninput={() => (customName = true)} disabled={form.busy} />
			{:else}
				<p class="nameline">
					<span>Username <strong>{username || 'same as Skyward'}</strong></span>
					<button class="linkbtn" type="button" onclick={() => (editName = true)}>Change</button>
				</p>
			{/if}
			<div class="pair">
				<Field label="Password" type="password" bind:value={password} autocomplete="new-password" hint="8+ characters" minlength={8} disabled={form.busy} />
				<Field label="Confirm" type="password" bind:value={confirm} autocomplete="new-password" disabled={form.busy} />
			</div>
		</fieldset>

		<fieldset class="step" disabled={form.busy}>
			<legend><span class="n">3</span>How it stores your data</legend>
			<div class="tiers" role="radiogroup" aria-label="How Skylight stores your data">
				{#each tiers as t (t.id)}
					{@const off = t.id === 2 && !app.features.backgroundSync}
					<label class="tier" class:on={tier === t.id} class:off>
						<input type="radio" name="tier" value={t.id} checked={tier === t.id} onchange={() => (tier = t.id)} disabled={form.busy || off} />
						<span>
							<strong>{t.name}{#if t.tag}<em class="tag">{t.tag}</em>{/if}{#if off} <em>(not enabled on this server)</em>{/if}</strong>
							<small>{t.body}</small>
						</span>
					</label>
				{/each}
			</div>
			{#if tier === 2}
				<p class="trust-note">
					The server keeps its own key so it can sign in without you. If its database and that key both
					leaked, your Skyward login could be read. You can switch back in Settings, which deletes that key.
				</p>
			{/if}
		</fieldset>

		{#if form.error}<p class="err" role="alert">{form.error}</p>{/if}
		{#if form.busy}<Progress value={form.progress} label={form.message} />{/if}

		<button bind:this={submitBtn} class="btn primary block" type="submit" disabled={form.busy || form.done}>
			{#if form.busy}<span class="spinner"></span> Creating…{:else}Create account{/if}
		</button>

		<p class="foot">Already have an account? <a class="linkbtn" href="/app/login">Sign in</a> · <a class="linkbtn" href="/app/guest">Try as guest</a></p>
	</form>
</AuthShell>

<style>
	/* fieldsets reset so the legend sits inline as a heading instead of notched into a border */
	.step { border: 0; padding: 0; margin: 0; min-width: 0; display: flex; flex-direction: column; gap: 12px; }
	.step + .step { padding-top: 18px; border-top: 1px solid var(--border); }
	.step legend { float: left; width: 100%; padding: 0; margin-bottom: 2px; display: flex; align-items: center; gap: 10px; font-weight: 600; }
	.n { width: 22px; height: 22px; flex: none; border-radius: 50%; display: grid; place-items: center; background: var(--surface-2); border: 1px solid var(--border); color: var(--text-2); font-size: 0.75rem; font-variant-numeric: tabular-nums; }
	.note { margin: 0; font-size: 0.8rem; color: var(--text-3); line-height: 1.45; }
	.nameline { margin: 0; display: flex; align-items: baseline; justify-content: space-between; gap: 12px; font-size: 0.88rem; color: var(--text-2); }
	.nameline strong { color: var(--text); font-weight: 600; margin-left: 4px; overflow-wrap: anywhere; }
	.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
	@media (max-width: 420px) { .pair { grid-template-columns: 1fr; } }

	.tiers { display: flex; flex-direction: column; gap: 8px; }
	.tier { display: flex; align-items: flex-start; gap: 12px; border: 1px solid var(--border); border-radius: 12px; padding: 12px 14px; cursor: pointer; transition: border-color 0.2s ease, background-color 0.2s ease; }
	.tier:hover:not(.off) { border-color: var(--text-3); }
	.tier.on { border-color: var(--text-2); background: var(--surface-2); }
	.tier.off { opacity: 0.5; cursor: default; }
	.tier input { margin-top: 4px; accent-color: var(--accent); }
	.tier strong { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 0.95rem; }
	.tier em { font-style: normal; color: var(--text-3); font-weight: 400; }
	.tier .tag { font-size: 0.68rem; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; padding: 1px 7px; border-radius: 999px; color: var(--good); background: color-mix(in srgb, var(--good) 14%, transparent); }
	.tier small { display: block; color: var(--text-3); font-size: 0.8rem; line-height: 1.45; margin-top: 3px; }
	.trust-note {
		margin: 0;
		border: 1px solid color-mix(in srgb, var(--warn) 45%, var(--border));
		background: color-mix(in srgb, var(--warn) 9%, transparent);
		border-radius: 12px;
		padding: 10px 14px;
		font-size: 0.8rem;
		line-height: 1.5;
		color: var(--text-2);
	}
	.foot { margin: 0; text-align: center; font-size: 0.88rem; color: var(--text-3); }
</style>
