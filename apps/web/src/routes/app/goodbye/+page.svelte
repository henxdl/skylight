<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	// after a delete: the leaving survey and a short window to undo it
	import { onMount } from 'svelte';
	import { fly } from 'svelte/transition';
	import { backOut, cubicOut } from 'svelte/easing';
	import { dropFarewell, heldFarewell } from '$lib/farewell';
	import { ms } from '$lib/motion';
	import { siteHref } from '$lib/site';
	import { gotoApp } from '$lib/navigate';
	import { page } from '$app/state';
	import { app, apiCall, errText, type Account } from '$lib/state.svelte';

	const LEAVE: ReadonlyArray<{ id: string; label: string }> = [
		{ id: 'not-needed', label: "I don't need it anymore" },
		{ id: 'graduated', label: 'I graduated or left Plano ISD' },
		{ id: 'privacy', label: "I'm worried about privacy or security" },
		{ id: 'broken', label: 'Something was broken or wrong' },
		{ id: 'skyward-fine', label: 'Skyward works fine for me' },
		{ id: 'other', label: 'Something else' }
	];

	const f = heldFarewell();
	let now = $state(Date.now());
	const left = $derived(f ? Math.max(0, f.until - now) : 0);
	const clock = $derived(`${Math.floor(left / 60_000)}:${String(Math.floor((left % 60_000) / 1000)).padStart(2, '0')}`);
	let why = $state('');
	let note = $state('');
	let sent = $state(false);
	let busy = $state<'' | 'send' | 'restore'>('');
	let err = $state('');

	onMount(() => {
		const t = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(t);
	});

	async function send(e: SubmitEvent) {
		e.preventDefault();
		if (!f || busy || (!why && !note.trim())) return;
		busy = 'send';
		try {
			await apiCall('POST', '/app/api/account/farewell', { token: f.token, reason: why, note });
			sent = true;
		} catch {
			sent = true;
		} finally {
			busy = '';
		}
	}

	async function restore() {
		if (!f || busy) return;
		busy = 'restore';
		err = '';
		try {
			const r = await apiCall<{ user: Account }>('POST', '/app/api/account/restore', { token: f.token });
			dropFarewell();
			await app.adoptAccount(r.user);
			if (!app.snapshot) void app.beginSync();
			await gotoApp(location.hostname, '/app');
		} catch (e) {
			err = errText(e, "This account can't be restored anymore.");
			busy = '';
		}
	}
</script>

<svelte:head><title>Goodbye · Skylight</title></svelte:head>

<main class="wrap">
	<i class="wash" aria-hidden="true"></i>
	<section class="card box" in:fly={{ y: 28, duration: ms(560), delay: ms(260), easing: backOut }}>
		<span class="mark" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" /><path d="m12 7.4-1.4 3.4 2.6 1.4-1.6 3.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg></span>
		<h1>We're sorry to see you go</h1>
		<p class="muted">Your account and everything stored for it is deleted.</p>

		{#if f && left > 0}
			<div class="undo">
				<p>Changed your mind? Your account can be restored for the next <strong class="num">{clock}</strong>.</p>
				<button class="btn primary block" type="button" disabled={!!busy} onclick={restore}>
					{#if busy === 'restore'}<span class="spinner"></span> Restoring…{:else}Restore my account{/if}
				</button>
				{#if err}<p class="bad" role="alert">{err}</p>{/if}
			</div>
		{/if}

		{#if f}
			{#if sent}
				<p class="thanks" in:fly={{ y: 8, duration: ms(260), easing: cubicOut }}>Thanks for the feedback.</p>
			{:else}
				<form class="survey" onsubmit={send}>
					<h2>Why did you leave?</h2>
					<div class="why" role="radiogroup" aria-label="Why did you leave?">
						{#each LEAVE as r (r.id)}
							<button type="button" role="radio" aria-checked={why === r.id} class={['wchip', why === r.id && 'on']} disabled={!!busy} onclick={() => (why = why === r.id ? '' : r.id)}>{r.label}</button>
						{/each}
					</div>
					<textarea rows="3" maxlength="1000" placeholder="Anything that could have been better?" bind:value={note} disabled={!!busy}></textarea>
					<button class="btn block" type="submit" disabled={!!busy || (!why && !note.trim())}>{busy === 'send' ? 'Sending…' : 'Send'}</button>
				</form>
			{/if}
		{/if}

		<a class="home" href={siteHref(page.url.host, '/')}>Back to getskylight.one</a>
	</section>
</main>

<style>
	.wrap {
		--red: var(--bad);
		position: fixed;
		inset: 0;
		display: grid;
		place-items: center;
		padding: 24px;
		overflow: hidden auto;
		background: radial-gradient(120% 80% at 50% 0%, color-mix(in srgb, var(--red) 22%, var(--bg)), var(--bg) 70%);
	}
	/* a red bloom from the middle that settles into the tint behind the card */
	.wash {
		position: fixed;
		inset: 50% auto auto 50%;
		width: 260vmax;
		height: 260vmax;
		border-radius: 50%;
		background: radial-gradient(circle, color-mix(in srgb, var(--red) 55%, transparent), transparent 60%);
		transform: translate(-50%, -50%) scale(0);
		animation: bloom 1.1s cubic-bezier(0.2, 0.7, 0.2, 1) forwards;
		pointer-events: none;
	}
	@keyframes bloom {
		0% { transform: translate(-50%, -50%) scale(0); opacity: 1; }
		60% { opacity: 0.9; }
		100% { transform: translate(-50%, -50%) scale(1); opacity: 0.25; }
	}
	.box {
		position: relative;
		width: 100%;
		max-width: 440px;
		display: flex;
		flex-direction: column;
		gap: 14px;
		padding: 28px 24px;
		border-color: color-mix(in srgb, var(--red) 45%, var(--border));
		background: color-mix(in srgb, var(--red) 6%, var(--surface));
		box-shadow: 0 24px 80px -24px color-mix(in srgb, var(--red) 55%, transparent);
	}
	.mark {
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		border-radius: 999px;
		color: var(--red);
		background: color-mix(in srgb, var(--red) 16%, transparent);
		animation: beat 1.4s cubic-bezier(0.3, 1.6, 0.5, 1) 0.6s both;
	}
	@keyframes beat {
		0% { transform: scale(0.4); opacity: 0; }
		40% { transform: scale(1.12); opacity: 1; }
		100% { transform: scale(1); }
	}
	h1 { margin: 0; font-size: var(--fs-lg); letter-spacing: -0.01em; color: var(--red); }
	:global(:root[data-motion='reduce']) .wash, :global(:root[data-motion='reduce']) .mark { animation: none; }
	:global(:root[data-motion='reduce']) .wash { transform: translate(-50%, -50%) scale(1); opacity: 0.25; }
	h2 { margin: 0; font-size: var(--fs-base); }
	p { margin: 0; }
	.undo { display: flex; flex-direction: column; gap: 10px; padding: 14px; border-radius: var(--radius-md); background: color-mix(in srgb, var(--red) 8%, var(--surface-2)); border: 1px solid color-mix(in srgb, var(--red) 30%, var(--border)); }
	.undo p { font-size: var(--fs-sm); color: var(--text-2); }
	.bad { color: var(--bad); }
	.survey { display: flex; flex-direction: column; gap: 10px; padding-top: 4px; }
	.why { display: flex; flex-wrap: wrap; gap: 6px; }
	.wchip { padding: 7px 12px; border-radius: 999px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text-2); font: inherit; font-size: var(--fs-sm); cursor: pointer; transition: background 0.2s ease, color 0.2s ease, border-color 0.2s ease; }
	.wchip:hover:not(:disabled) { color: var(--text); }
	.wchip.on { background: var(--red); color: var(--bg); border-color: var(--red); }
	textarea { width: 100%; resize: vertical; padding: 10px 12px; border-radius: var(--radius-md); border: 1px solid var(--border); background: var(--surface-2); color: var(--text); font: inherit; font-size: var(--fs-sm); }
	.thanks { color: var(--text-2); font-size: var(--fs-sm); }
	.home { align-self: center; font-size: var(--fs-sm); color: var(--text-3); }
</style>
