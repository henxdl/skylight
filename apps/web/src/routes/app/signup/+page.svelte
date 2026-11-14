<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { gotoApp } from '$lib/navigate';
	import { tick } from 'svelte';
	import { fade, fly, slide } from 'svelte/transition';
	import AuthShell from '$lib/components/AuthShell.svelte';
	import Field from '$lib/components/Field.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import Progress from '$lib/components/Progress.svelte';
	import Toggle from '$lib/components/Toggle.svelte';
	import { AuthForm, codeOf } from '$lib/authform.svelte';
	import { layer } from '$lib/layers';
	import { REPO_URL } from '$lib/marketing/nav';
	import { ms } from '$lib/motion';
	import { loginName } from '@skylight/core';
	import { app, apiCall, checkSkyward, type Account } from '$lib/state.svelte';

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
	let skyUser = $state('');
	let skyPw = $state('');
	const form = new AuthForm();
	const CHECKING = 'Checking your Skyward login…';
	// a resubmit after a taken username reuses the check instead of signing in again
	let proven: { key: string; proof: string } | null = null;

	// marketing CTAs land here, someone already signed in goes straight to the app
	$effect(() => {
		if (app.ready && app.account && !form.busy && !form.done) void gotoApp(location.hostname, '/app', { replaceState: true });
	});

	let whyOpen = $state(false);
	let whyEl = $state<HTMLDivElement | null>(null);
	let whyBtn = $state<HTMLButtonElement>();

	$effect(() => {
		if (whyOpen) return layer(closeWhy);
	});

	async function openWhy() {
		whyOpen = true;
		await tick();
		whyEl?.focus();
	}

	function closeWhy() {
		whyOpen = false;
		whyBtn?.focus();
	}

	const STEPS = ['Your Skyward login', 'Your Skylight sign-in'];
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
	const FIELD_OF: Record<string, string> = {
		'skyward-required': 'skyUser',
		'skyward-rejected': 'skyPw',
		'skyward-taken': 'skyUser',
		'username-taken': 'username',
		'bad-username': 'username',
		'weak-password': 'password'
	};

	const reusable = $derived(skyPw.length >= MIN_PW);
	const reuse = $derived(samePw && reusable);

	async function go(to: number) {
		dir = to > step ? 1 : -1;
		step = to;
		await tick();
		stepEl?.querySelector<HTMLElement>('input:not(.pm)')?.focus();
	}

	const submit = (e: SubmitEvent) => {
		e.preventDefault();
		if (step === 0) {
			skyUser = loginName(skyUser);
			if (!customName) username = skyUser;
			return void go(1);
		}
		username = loginName(username);
		if (!reuse && password !== confirm) return form.fail('confirm', 'The passwords do not match.');
		return form.run(async () => {
			const pw = reuse ? skyPw : password;
			const body = { username: username.trim() || skyUser.trim(), password: pw, tier: 1, skyward: { username: skyUser, password: skyPw } };
			const key = `${skyUser}\n${skyPw}`;
			let r: { user: Account };
			try {
				if (proven?.key !== key) {
					form.tally.lead();
					form.message = CHECKING;
					const proof = await checkSkyward(body, (p) => {
						form.onProgress(p);
						form.message = CHECKING;
					});
					proven = { key, proof };
				}
				r = await apiCall<{ user: Account }>('POST', '/app/api/auth/signup', { ...body, proof: proven.proof });
			} catch (err) {
				const code = codeOf(err) ?? '';
				const to = STEP_OF[code];
				if (FIELD_OF[code] === 'username') editName = true;
				// form.run sets the error after this rethrow, so it shows on the step we land on
				if (to != null) await go(to);
				throw err;
			}
			skyPw = password = confirm = '';
			proven = null;
			await app.adoptAccount(r.user);
			await app.suppressTutorialIfAlreadySeen(skyUser);
			form.tally.handoff();
			form.show();
			void app.beginSync(undefined, undefined, form.sync);
			form.done = true;
			await shell.playSuccess(submitBtn);
			await gotoApp(location.hostname, '/app');
		}, (err) => FIELD_OF[codeOf(err) ?? '']);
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
						<Field label="PISD username" placeholder="first.last.1" bind:value={skyUser} oninput={() => { if (!customName) username = skyUser; form.clear('skyUser'); }} autocomplete="section-pisd username" error={form.errOn('skyUser')} disabled={form.busy} />
						<Field label="PISD password" type="password" bind:value={skyPw} autocomplete="section-pisd current-password" error={form.errOn('skyPw')} oninput={() => form.clear('skyPw')} disabled={form.busy} />
						<p class="note">Used to sign in to Skyward for you, and stored encrypted. <button bind:this={whyBtn} class="linkbtn why" type="button" onclick={openWhy}>Why do you need my password?</button></p>
					{:else if step === 1}
						{#if editName}
							<div class="rev" in:slide={{ duration: ms(260) }}>
								<Field label="Skylight username" bind:value={username} autocomplete="username" error={form.errOn('username')} oninput={() => { customName = true; form.clear('username'); }} disabled={form.busy} />
							</div>
						{:else}
							<!-- password managers pair the new password with a username field -->
							<input class="pm" type="text" value={username || skyUser} autocomplete="username" tabindex="-1" aria-hidden="true" readonly />
							<p class="row">
								<span>Username <strong>{username || skyUser}</strong></span>
								<button class="linkbtn" type="button" onclick={() => (editName = true)}>Change</button>
							</p>
						{/if}

						{#if reusable}
							<Toggle label="Use my PISD password" checked={samePw} disabled={form.busy} onchange={(v) => (samePw = v)}>
								Changing your PISD password later won't change this one.
							</Toggle>
						{:else}
							<p class="note">Your PISD password is shorter than {MIN_PW} characters, so pick a separate one here.</p>
						{/if}

						{#if !reuse}
							<div class="rev" transition:slide={{ duration: ms(260) }}>
								<div class="revin" transition:fade={{ duration: ms(200) }}>
									<Field label="Skylight password" type="password" bind:value={password} autocomplete="new-password" hint="{MIN_PW}+ characters" minlength={MIN_PW} error={form.errOn('password')} oninput={() => form.clear('password')} disabled={form.busy} />
									<Field label="Confirm password" type="password" bind:value={confirm} autocomplete="new-password" error={form.errOn('confirm')} oninput={() => form.clear('confirm')} disabled={form.busy} />
								</div>
							</div>
						{/if}
					{/if}
				</fieldset>
			{/key}
		</div>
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

{#if whyOpen}
	<Sheet bind:panel={whyEl} onclose={closeWhy} labelledby="why-title" describedby="why-body" width="420px">
		<div class="head">
			<h2 id="why-title">Why Skylight needs your password</h2>
			<button class="close" type="button" onclick={closeWhy} aria-label="Close"><Icon name="x" size={18} /></button>
		</div>
		<div id="why-body" class="body">
			<p>Skyward has no way for other apps to read your grades, so Skylight signs in to Skyward for you, the same way you do.</p>
			<p>Your Skyward login is encrypted with a key made from your Skylight password. That key is never saved, so nobody can open your login without your password, including whoever runs the server.</p>
			<p>If you'd rather the server not keep it at all, turn on browser-only login in Settings after you sign up.</p>
		</div>
		<div class="links">
			<a class="btn" href="/security">How it's protected</a>
			<a class="btn" href={REPO_URL} target="_blank" rel="noopener noreferrer">Read the code <Icon name="arrow" size={15} /></a>
		</div>
	</Sheet>
{/if}

<style>
	.track { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 6px; }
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
	.pm { position: absolute; width: 1px; height: 1px; padding: 0; border: 0; opacity: 0; pointer-events: none; }


	.nav { display: flex; gap: 10px; }
	.nav .btn:not(.block) { padding: 13px 18px; border-radius: 12px; }
	.nav .block { flex: 1; width: auto; }
	.foot { margin: 0; text-align: center; font-size: 0.88rem; color: var(--text-3); }
	.why { font-size: inherit; }
	.head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
	h2 { margin: 0; font-size: 1.1rem; }
	.close { display: grid; place-items: center; flex: none; width: 32px; height: 32px; background: var(--surface-2); border: 1px solid var(--border); border-radius: 999px; color: var(--text-2); cursor: pointer; }
	.close:hover { color: var(--text); }
	.body p { margin: 12px 0 0; font-size: 0.9rem; line-height: 1.5; color: var(--text-2); }
	.links { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 18px; }
	.links .btn { padding: 8px 14px; font-size: 0.88rem; }
</style>
