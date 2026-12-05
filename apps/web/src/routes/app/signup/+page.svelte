<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { gotoApp } from '$lib/navigate';
	import { tick } from 'svelte';
	import { fade, fly, slide } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import AuthShell from '$lib/components/AuthShell.svelte';
	import Field from '$lib/components/Field.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import Progress from '$lib/components/Progress.svelte';
	import Toggle from '$lib/components/Toggle.svelte';
	import { AuthForm, carryLogin, codeOf, takeLogin } from '$lib/authform.svelte';
	import { layer } from '$lib/layers';
	import { REPO_URL } from '$lib/marketing/nav';
	import { trackSignupOk, trackSignupSubmit } from '$lib/analytics';
	import { ms } from '$lib/motion';
	import { loginName } from '@skylight/core';
	import { app, apiCall, checkSkyward, type Account } from '$lib/state.svelte';

	let shell: AuthShell;
	let submitBtn = $state<HTMLButtonElement>();
	let demoBtn = $state<HTMLButtonElement>();
	let okBtn = $state<HTMLButtonElement>();
	let gateEl = $state<HTMLElement>();
	let stepEl = $state<HTMLElement>();
	let step = $state(0);
	let dir = $state(1);
	const carried = takeLogin();
	let username = $state(carried?.username ?? '');
	let customName = $state(false);
	let editName = $state(false);
	let samePw = $state(true);
	let password = $state(carried?.password ?? '');
	let confirm = $state('');
	let skyUser = $state(carried?.username ?? '');
	let skyPw = $state(carried?.password ?? '');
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

	let gate = $state(false);
	let agreed = $state(false);
	let agree: (() => void) | null = null;
	let more = $state(false);
	// long enough to read the first lines before the button unlocks
	const GATE_WAIT_S = 5;
	let wait = $state(0);
	$effect(() => {
		if (!gate) return;
		wait = GATE_WAIT_S;
		const t = setInterval(() => {
			wait = Math.max(0, wait - 1);
			if (wait === 0) clearInterval(t);
		}, 1000);
		return () => clearInterval(t);
	});

	function understand() {
		agreed = true;
		agree?.();
	}

	const ungate = () => shell.morph(() => (gate = false));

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
		trackSignupSubmit();
		agreed = false;
		void shell.morph(() => (gate = true)).then(() => gateEl?.focus());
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
				await ungate();
				// form.run sets the error after this rethrow, so it shows on the step we land on
				if (to != null) await go(to);
				throw err;
			}
			skyPw = password = confirm = '';
			proven = null;
			await app.adoptAccount(r.user);
			trackSignupOk();
			await app.suppressTutorialIfAlreadySeen(skyUser);
			form.tally.handoff();
			form.show();
			void app.beginSync(form.sync);
			// the first sync runs while the explanation is read, nothing waits on it
			if (!agreed) await new Promise<void>((r) => (agree = r));
			agree = null;
			form.done = true;
			await shell.playSuccess(okBtn);
			await gotoApp(location.hostname, '/app');
		}, (err) => {
			if (gate) void ungate();
			return FIELD_OF[codeOf(err) ?? ''];
		});
	};
</script>

<svelte:head><title>Create account · Skylight</title></svelte:head>

<AuthShell bind:this={shell}>
	<form class="auth-form stagger" onsubmit={submit}>
		<div class="swap">
			{#key gate}
				<div in:fly={{ y: gate ? 18 : -18, duration: ms(460), delay: ms(120), easing: cubicOut }} out:fly={{ y: gate ? -18 : 18, duration: ms(240) }}>
					{#if gate}
						<h1 id="gate-title" class="auth-title">Wait a second; why do you need my password?</h1>
					{:else}
						<h1 class="auth-title">Create your account</h1>
						<p class="auth-sub">Your Skyward login confirms it's you, so there's no email.</p>
					{/if}
				</div>
			{/key}
		</div>

		{#if !gate}
			<div class="track" aria-hidden="true">
				{#each STEPS as s, i (s)}
					<i class:on={i <= step}></i>
				{/each}
			</div>
		{/if}

		<div class="stage">
			{#if gate}
				<div class="gate" bind:this={gateEl} tabindex="-1" aria-labelledby="gate-title" role="group" in:fly={{ y: 14, duration: ms(420), delay: ms(200), easing: cubicOut }}>
					<p>Skyward has no way for other apps to read your grades, so Skylight signs in to Skyward for you, the same way you do.</p>
					<p>Your Skyward login is locked with military-grade encryption, using a key made from your Skylight password. Nobody can open your login or your grades without that password, including me. It would take billions of years for someone to retrieve it.</p>
					<p>Don't believe me? <a class="linkbtn" href={REPO_URL} target="_blank" rel="noopener noreferrer">Read the code yourself on GitHub</a>.</p>
					<button type="button" class="linkbtn more" aria-expanded={more} aria-controls="gate-more" onclick={() => (more = !more)}>Learn more<span class="mchev" class:open={more}><Icon name="back" size={12} /></span></button>
					{#if more}
						<div class="gmore" id="gate-more" transition:slide={{ duration: ms(260), easing: cubicOut }}>
							<p>Your password goes through 600,000 rounds of PBKDF2 (SHA-256) to make a 256-bit key. That key unlocks a second key, which encrypts your Skyward login and grades with AES-256-GCM. Each encrypted value is bound to your account, so it can't be moved onto someone else's.</p>
							<p>The key from your password is never stored. It rides in your encrypted session cookie and is gone when you sign out.</p>
							<p><a class="linkbtn" href="/security" target="_blank" rel="noopener noreferrer">Read the full security write-up</a></p>
						</div>
					{/if}
					{#if agreed}<Progress value={form.progress} label={form.message} />{/if}
					<button bind:this={okBtn} class="btn primary block" type="button" disabled={agreed || wait > 0} onclick={understand}>
						{#if agreed}<span class="spinner"></span> Creating…{:else if wait > 0}I understand ({wait}){:else}I understand{/if}
					</button>
				</div>
			{:else}
				{#key step}
					<fieldset class="step" bind:this={stepEl} disabled={form.busy} in:fly={{ x: 18 * dir, duration: ms(260) }}>
						<legend><span class="n" aria-live="polite">Step {step + 1} of {STEPS.length}</span>{STEPS[step]}</legend>

						{#if step === 0}
							<Field label="PISD username" placeholder="first.last.1" bind:value={skyUser} oninput={() => { if (!customName) username = skyUser; form.clear('skyUser'); }} autocomplete="section-pisd username" error={form.errOn('skyUser')} disabled={form.busy} />
							<Field label="PISD password" type="password" bind:value={skyPw} autocomplete="section-pisd current-password" error={form.errOn('skyPw')} oninput={() => form.clear('skyPw')} disabled={form.busy} />
							<p class="note"><button bind:this={whyBtn} class="linkbtn why" type="button" onclick={openWhy}>Why do you need my password?</button></p>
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
			{/if}
		</div>

		{#if !gate}
			{#if form.busy}<Progress value={form.progress} label={form.message} />{/if}

			<div class="nav">
				{#if step > 0}
					<button class="btn" type="button" onclick={() => go(step - 1)} disabled={form.busy || form.done}>Back</button>
				{/if}
				<button bind:this={submitBtn} class="btn primary block" type="submit" disabled={form.busy || form.done}>
					{#if form.busy}<span class="spinner"></span> Creating…{:else if step < STEPS.length - 1}Next{:else}Create account{/if}
				</button>
			</div>

			<div class="divider">or</div>
			<button bind:this={demoBtn} class="btn block" type="button" disabled={form.busy || form.done} onclick={() => shell.tryDemo(demoBtn)}>Try it with sample data</button>

			<p class="foot">Already have an account? <a class="linkbtn" href="/app/login" onclick={() => carryLogin(username.trim() || loginName(skyUser.trim()), reuse ? skyPw : password)}>Sign in</a></p>
		{/if}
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
	.swap { display: grid; }
	.swap > * { grid-area: 1 / 1; }
	.gate { display: flex; flex-direction: column; gap: 12px; outline: none; }
	.gate p { margin: 0; font-size: 0.92rem; line-height: 1.55; color: var(--text-2); }
	.gate .btn { margin-top: 6px; }
	.more { display: inline-flex; align-items: center; gap: 4px; align-self: flex-start; }
	.mchev { display: grid; transform: rotate(-90deg); transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1); }
	.mchev.open { transform: rotate(90deg); }
	:global(:root[data-motion='reduce']) .mchev { transition: none; }
	.gmore { display: flex; flex-direction: column; gap: 10px; padding-left: 12px; border-left: 2px solid var(--border); }
	.gmore p { font-size: 0.86rem; }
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
