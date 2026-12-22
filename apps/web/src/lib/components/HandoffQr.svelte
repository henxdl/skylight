<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	// one-time sign-in code for the phone, refreshes itself till it's scanned
	import { onMount } from 'svelte';
	import { backOut } from 'svelte/easing';
	import { fade, scale } from 'svelte/transition';
	import Icon from '$lib/components/Icon.svelte';
	import { trackPhone } from '$lib/analytics';
	import { haptic } from '$lib/haptics';
	import { ms } from '$lib/motion';
	import { qrEncode } from '$lib/qr';
	import { apiCall, app, errText } from '$lib/state.svelte';

	let { onused }: { onused?: () => void } = $props();

	const POLL_MS = 2000;
	const QUIET = 4;
	// each code lives 2 minutes, a few in a row stays inside the create and poll rate limits
	const MAX_CODES = 4;

	let code = $state<{ id: string; exp: number; path: string; n: number } | null>(null);
	let status = $state<'loading' | 'waiting' | 'used' | 'stale' | 'error'>('loading');
	let failed = $state('');
	let made = 0;
	let tracked = false;
	let busy = false;
	let gone = false;

	const live = $derived(app.serverMode && !app.demo);
	const local = $derived(!!app.account?.localLogin);

	async function create() {
		if (gone) return;
		status = 'loading';
		try {
			const r = await apiCall<{ id: string; key: string; exp: number }>('POST', '/app/api/handoff');
			if (gone) return;
			made++;
			const q = qrEncode(`${location.origin}/app/handoff#${r.id}.${r.key}`);
			let path = '';
			q.modules.forEach((row, y) =>
				row.forEach((c, x) => c && (path += `M${x + QUIET} ${y + QUIET}h1v1h-1z`))
			);
			code = { id: r.id, exp: r.exp, path, n: q.size + QUIET * 2 };
			status = 'waiting';
			if (!tracked) trackPhone('qr-shown');
			tracked = true;
		} catch (e) {
			failed = errText(e, "Couldn't make a sign-in code.");
			status = 'error';
		}
	}

	async function poll() {
		if (busy || status !== 'waiting' || !code || document.hidden) return;
		busy = true;
		try {
			const id = code.id;
			const r = await apiCall<{ state: 'waiting' | 'used' | 'expired' }>(
				'GET',
				`/app/api/handoff?id=${encodeURIComponent(id)}`
			);
			if (gone || code?.id !== id) return;
			if (r.state === 'used') {
				status = 'used';
				haptic('success');
				onused?.();
			} else if (r.state === 'expired' || Date.now() >= code.exp) {
				if (made >= MAX_CODES) status = 'stale';
				else await create();
			}
		} catch {
			/* a missed poll just waits for the next one */
		} finally {
			busy = false;
		}
	}

	function again() {
		made = 0;
		void create();
	}

	onMount(() => {
		if (!live || local) return;
		void create();
		const t = setInterval(() => void poll(), POLL_MS);
		return () => {
			gone = true;
			clearInterval(t);
		};
	});
</script>

<div class="hq" aria-live="polite">
	{#if !live}
		<p class="none">Create an account to use Skylight on your phone.</p>
	{:else if app.account?.localLogin}
		<p class="none">Your Skyward login is saved only in this browser, so sign in on your phone with your password at getskylight.one.</p>
	{:else if status === 'used'}
		<div class="done" in:scale={{ start: 0.6, duration: ms(420), easing: backOut }}>
			<span class="tick"><Icon name="check" size={34} /></span>
			<strong>Signed in on your phone</strong>
		</div>
	{:else}
		<div class="frame" class:dim={status !== 'waiting'}>
			{#if code}
				<!-- always black on white, phone cameras misread an inverted code in dark mode -->
				{#key code.id}
					<svg
						viewBox="0 0 {code.n} {code.n}"
						width="200"
						height="200"
						shape-rendering="crispEdges"
						role="img"
						aria-label="QR code to sign in on your phone"
						in:fade={{ duration: ms(200) }}
					>
						<rect width={code.n} height={code.n} fill="#fff" />
						<path d={code.path} fill="#000" />
					</svg>
				{/key}
			{:else}
				<span class="spinner" aria-hidden="true"></span>
			{/if}
			{#if status === 'stale' || status === 'error'}
				<div class="over">
					{#if status === 'error'}<p>{failed}</p>{/if}
					<button class="btn primary" type="button" onclick={again}>Show a new code</button>
				</div>
			{/if}
		</div>
	{/if}
</div>

<style>
	.hq {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 10px;
	}
	.frame {
		position: relative;
		display: grid;
		place-items: center;
		width: 216px;
		height: 216px;
		padding: 8px;
		background: #fff;
		border-radius: var(--radius);
		box-shadow: var(--shadow);
	}
	.frame svg {
		display: block;
		width: 200px;
		height: 200px;
		transition:
			opacity 0.2s ease,
			filter 0.2s ease;
	}
	.frame.dim svg {
		opacity: 0.15;
		filter: blur(3px);
	}
	.over {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 8px;
		padding: 16px;
		text-align: center;
	}
	.over p {
		margin: 0;
		color: #222;
		font-size: var(--fs-sm);
		line-height: 1.4;
	}
	.none {
		margin: 0;
		padding: 18px 16px;
		text-align: center;
		line-height: 1.5;
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: var(--radius);
	}
	.done {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 12px;
		width: 216px;
		height: 216px;
		text-align: center;
	}
	.tick {
		display: grid;
		place-items: center;
		width: 64px;
		height: 64px;
		border-radius: 999px;
		background: var(--good);
		color: var(--bg);
	}
	.frame .spinner {
		width: 24px;
		height: 24px;
		color: #555;
	}
</style>
