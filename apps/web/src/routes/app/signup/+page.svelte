<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { cubicOut } from 'svelte/easing';
	import { gotoApp } from '$lib/navigate';
	import { tick } from 'svelte';
	import { fade, fly, slide } from 'svelte/transition';
	import AuthShell from '$lib/components/AuthShell.svelte';
	import Field from '$lib/components/Field.svelte';
	import Progress from '$lib/components/Progress.svelte';
	import Toggle from '$lib/components/Toggle.svelte';
	import { AuthForm } from '$lib/authform.svelte';
	import { ms } from '$lib/motion';
	import { loginName } from '@skylight/core';
	import { app, apiCall, ApiError, type Account } from '$lib/state.svelte';

	let shell: AuthShell;
	let submitBtn = $state<HTMLButtonElement>();
	let stepEl = $state<HTMLElement>();
	let step = $state(0);
	let dir = $state(1);
	let username = $state('');
	let customName = $state(false);
	let editName = $state(false);
	let samePw = $state(true);
	let password = $state('');
	let confirm = $state('');
	let tier = $state<1 | 2>(2);
	// background alerts are the default, a server without them falls back to the plain tier once it has said so
	$effect(() => {
		if (app.meChecked && !app.features.backgroundSync) tier = 1;
	});
	let skyUser = $state('');
	let skyPw = $state('');
	const form = new AuthForm();

	const STEPS = ['Your Skyward login', 'Your Skylight sign-in', 'How it stores your data'];
	// matches the server's weak-password rule, a shorter skyward password can't be reused
	const MIN_PW = 8;

	// which step to send someone back to when the server rejects the signup
	const STEP_OF: Record<string, number> = {
		'skyward-required': 0,
		'skyward-rejected': 0,
		'skyward-unreachable': 0,
		'skyward-taken': 0,
		'username-taken': 1,
		'bad-username': 1,
		'weak-password': 1
	};

	const tiers = [
		{
			id: 2 as const,
			name: 'Background alerts',
			body: 'The default. Checks every 15 minutes and can notify your phone, even with Skylight closed.'
		},
		{
			id: 1 as const,
			name: 'Saved & encrypted',
			body: 'Only your password can unlock your data. Checks for new grades every 5 minutes while the app is open.'
		}
	];

	const reusable = $derived(skyPw.length >= MIN_PW);
	const reuse = $derived(samePw && reusable);

	async function go(to: number) {
		form.error = '';
		dir = to > step ? 1 : -1;
		step = to;
		await tick();
		stepEl?.querySelector<HTMLElement>('input:not([type="radio"]), input:checked')?.focus();
	}

	function next() {
		if (step === 0) skyUser = loginName(skyUser);
		if (step === 1) {
			username = loginName(username);
			if (!reuse && password !== confirm) {
				form.error = 'The passwords do not match.';
				return;
			}
		}
		void go(step + 1);
	}

	const submit = (e: SubmitEvent) => {
		e.preventDefault();
		if (step < STEPS.length - 1) return next();
		return form.run(async () => {
			form.message = 'Checking your Skyward login…';
			form.progress = 0.1;
			const pw = reuse ? skyPw : password;
			const body = { username: username.trim() || skyUser.trim(), password: pw, tier, skyward: { username: skyUser, password: skyPw } };
			let r: { user: Account };
			try {
				r = await apiCall<{ user: Account }>('POST', '/app/api/auth/signup', body);
			} catch (err) {
				const to = err instanceof ApiError && err.code ? STEP_OF[err.code] : undefined;
				// form.run sets the error after this rethrow, so it shows on the step we land on
				if (to != null) await go(to);
				throw err;
			}
			skyPw = password = confirm = '';
			await app.adoptAccount(r.user);
			await app.suppressTutorialIfAlreadySeen(skyUser);
			void app.beginSync();
			form.done = true;
			await shell.playSuccess(submitBtn);
			await gotoApp(location.hostname, '/app');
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

		<div class="track" aria-hidden="true">
			{#each STEPS as s, i (s)}
				<i class:on={i <= step}></i>
			{/each}
		</div>

		<div class="stage">
			{#key step}
				<fieldset class="step" bind:this={stepEl} disabled={form.busy} in:fly={{ x: 18 * dir, duration: ms(260) }}>
					<legend><span class="n" aria-live="polite">Step {step + 1} of {STEPS.length}</span>{STEPS[step]}</legend>

					{#if step === 0}
						<Field label="Skyward username" bind:value={skyUser} oninput={() => { if (!customName) username = skyUser; }} autocomplete="off" disabled={form.busy} />
						<Field label="Skyward password" type="password" bind:value={skyPw} autocomplete="off" disabled={form.busy} />
						<p class="note">Used to sign in to Skyward for you, and stored encrypted.</p>
					{:else if step === 1}
						{#if editName}
							<div class="rev" in:slide={{ duration: ms(260) }}>
								<Field label="Skylight username" bind:value={username} autocomplete="off" oninput={() => (customName = true)} disabled={form.busy} />
							</div>
						{:else}
							<p class="row">
								<span>Username <strong>{username || skyUser}</strong></span>
								<button class="linkbtn" type="button" onclick={() => (editName = true)}>Change</button>
							</p>
						{/if}

						{#if reusable}
							<Toggle label="Use my Skyward password" checked={samePw} disabled={form.busy} onchange={(v) => (samePw = v)}>
								Changing your Skyward password later won't change this one.
							</Toggle>
						{:else}
							<p class="note">Your Skyward password is shorter than {MIN_PW} characters, so pick a separate one here.</p>
						{/if}

						{#if !reuse}
							<div class="rev" transition:slide={{ duration: ms(260) }}>
								<div class="revin" transition:fade={{ duration: ms(200) }}>
									<Field label="Skylight password" type="password" bind:value={password} autocomplete="new-password" hint="{MIN_PW}+ characters" minlength={MIN_PW} disabled={form.busy} />
									<Field label="Confirm password" type="password" bind:value={confirm} autocomplete="new-password" disabled={form.busy} />
								</div>
							</div>
						{/if}
					{:else}
						<div class="tiers" role="radiogroup" aria-label="How Skylight stores your data">
							{#each tiers as t (t.id)}
								{@const off = t.id === 2 && !app.features.backgroundSync}
								<label class="tier" class:on={tier === t.id} class:off>
									<input type="radio" name="tier" value={t.id} checked={tier === t.id} onchange={() => (tier = t.id)} disabled={form.busy || off} />
									<span>
										<strong>{t.name}{#if off} <em>(not enabled on this server)</em>{/if}</strong>
										<small>{t.body}</small>
									</span>
								</label>
							{/each}
						</div>
						{#if tier === 2}
							<p class="trust-note" transition:slide={{ duration: ms(260) }}>
								<span in:fly={{ y: -6, duration: ms(260), delay: ms(80) }}>
									My server keeps its own copy of your key so it can check while you're away, which makes this
									less private than Saved & encrypted. You can switch back in Settings any time, and that deletes
									the copy.
								</span>
							</p>
						{/if}
					{/if}
				</fieldset>
			{/key}
		</div>

		{#if form.error}<p class="err" role="alert" transition:slide={{ duration: ms(240), easing: cubicOut }}>{form.error}</p>{/if}
		{#if form.busy}<Progress value={form.progress} label={form.message} />{/if}

		<div class="nav">
			{#if step > 0}
				<button class="btn" type="button" onclick={() => go(step - 1)} disabled={form.busy || form.done}>Back</button>
			{/if}
			<button bind:this={submitBtn} class="btn primary block" type="submit" disabled={form.busy || form.done}>
				{#if form.busy}<span class="spinner"></span> Creating…{:else if step < STEPS.length - 1}Next{:else}Create account{/if}
			</button>
		</div>

		<p class="foot">Already have an account? <a class="linkbtn" href="/app/login">Sign in</a> · <a class="linkbtn" href="/app/guest">Try as guest</a></p>
	</form>
</AuthShell>

<style>
	.track { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
	.track i { height: 4px; border-radius: 999px; background: var(--border); transition: background-color 0.3s ease; }
	.track i.on { background: var(--text-2); }
	/* clips the sideways slide so it doesn't poke past the card edge */
	.stage { overflow: hidden; margin: -4px; padding: 4px; }
	.step { border: 0; padding: 0; margin: 0; min-width: 0; display: flex; flex-direction: column; gap: 14px; }
	.step legend { float: left; width: 100%; padding: 0; display: flex; flex-direction: column; gap: 2px; font-weight: 600; font-size: 1.05rem; }
	.n { font-size: 0.75rem; font-weight: 500; color: var(--text-3); }
	/* reveal wrappers keep their own gap so the slide doesn't pop when the parent gap changes */
	.rev { margin: 0; }
	.revin { display: flex; flex-direction: column; gap: 14px; }
	.note { margin: 0; font-size: 0.8rem; color: var(--text-3); line-height: 1.45; }
	.row { margin: 0; display: flex; align-items: baseline; justify-content: space-between; gap: 12px; font-size: 0.88rem; color: var(--text-2); }
	.row strong { color: var(--text); font-weight: 600; margin-left: 4px; overflow-wrap: anywhere; }

	.tiers { display: flex; flex-direction: column; gap: 8px; }
	.tier { display: flex; align-items: flex-start; gap: 12px; border: 1px solid var(--border); border-radius: 12px; padding: 12px 14px; cursor: pointer; transition: border-color 0.2s ease, background-color 0.2s ease; }
	.tier:hover:not(.off) { border-color: var(--text-3); }
	.tier.on { border-color: var(--text-2); background: var(--surface-2); }
	.tier.off { opacity: 0.5; cursor: default; }
	.tier input { margin-top: 4px; accent-color: var(--accent); }
	.tier strong { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 0.95rem; }
	.tier em { font-style: normal; color: var(--text-3); font-weight: 400; }
	.tier small { display: block; color: var(--text-3); font-size: 0.8rem; line-height: 1.45; margin-top: 3px; }
	.trust-note {
		margin: 0;
		overflow: hidden;
		border: 1px solid color-mix(in srgb, var(--warn) 45%, var(--border));
		background: color-mix(in srgb, var(--warn) 9%, transparent);
		border-radius: 12px;
		padding: 10px 14px;
		font-size: 0.8rem;
		line-height: 1.5;
		color: var(--text-2);
	}
	.trust-note span { display: block; }

	.nav { display: flex; gap: 10px; }
	.nav .btn:not(.block) { padding: 13px 18px; border-radius: 12px; }
	.nav .block { flex: 1; width: auto; }
	.foot { margin: 0; text-align: center; font-size: 0.88rem; color: var(--text-3); }
</style>
