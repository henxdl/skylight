<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	// popup for replies to your feedback, fetches its own, shows each once and marks it seen server-side
	import { tick } from 'svelte';
	import { fade, scale } from 'svelte/transition';
	import type { ReplyView } from '@skylight/core';
	import Icon from '$lib/components/Icon.svelte';
	import { loadReplies, markReplySeen } from '$lib/feedbackReplies';
	import { readGuestToken } from '$lib/guestToken';
	import { ms } from '$lib/motion';
	import { app } from '$lib/state.svelte';

	const LABEL: Record<ReplyView['category'], string> = { bug: 'Bug', idea: 'Idea', other: 'Other' };

	const fmtDay = (ms: number): string => new Date(ms).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });

	let queue = $state<ReplyView[]>([]);
	let panel = $state<HTMLDivElement | null>(null);
	const cur = $derived(queue[0] ?? null);
	let checkedFor: string | null = null;

	// once per sign-in; a guest is known by the token from its last sync, which lands with the first snapshot
	$effect(() => {
		const signedIn = !!app.account;
		const guest = !signedIn && !app.demo && app.snapshot ? readGuestToken() : null;
		const id = signedIn ? `a:${app.account?.username}` : guest ? `g:${guest}` : null;
		if (!id) {
			checkedFor = null;
			queue = [];
			return;
		}
		if (checkedFor === id) return;
		checkedFor = id;
		loadReplies(signedIn)
			.then((r) => {
				queue = r.filter((x) => !x.seen);
				if (queue.length) void tick().then(() => panel?.focus());
			})
			.catch(() => {
				/* best-effort, the reply still shows on the next load */
			});
	});

	function close() {
		const r = cur;
		if (!r) return;
		queue = queue.slice(1);
		// fire and forget, if it fails the popup just comes back next load
		markReplySeen(r.id, !!app.account).catch(() => {});
		if (queue.length) void tick().then(() => panel?.focus());
	}
	function onKeydown(e: KeyboardEvent) {
		if (cur && e.key === 'Escape') close();
	}
</script>

<svelte:window onkeydown={onKeydown} />

{#if cur}
	{#key cur.id}
		<div class="popup-backdrop" aria-hidden="true" onclick={close} transition:fade={{ duration: ms(240) }}></div>
		<!-- the wrap covers the backdrop, so a click on its own padding is the outside click -->
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -- escape closes it from the window keydown -->
		<div class="wrap" onclick={(e) => e.target === e.currentTarget && close()}>
			<div
				class="panel popup-surface"
				role="dialog"
				aria-modal="true"
				aria-labelledby="fbr-title"
				bind:this={panel}
				tabindex="-1"
				transition:scale={{ start: 0.94, duration: ms(260) }}
			>
				<div class="head">
					<span class="badge" aria-hidden="true"><Icon name="message" size={18} /></span>
					<div class="ttl">
						<h2 id="fbr-title">The Skylight team has responded to your feedback</h2>
						<p class="date faint">{fmtDay(cur.at)}</p>
					</div>
					<button class="close" type="button" onclick={close} aria-label="Close"><Icon name="x" size={18} /></button>
				</div>
				<section class="blk" aria-label="Your feedback">
					<span class="lab faint">Your feedback · {LABEL[cur.category]}</span>
					<p class="msg muted">{cur.message}</p>
				</section>
				<section class="blk resp" aria-label="Response">
					<span class="lab faint">Response</span>
					<p class="reply">{cur.reply}</p>
					<p class="sign faint">The Skylight team</p>
				</section>
				<div class="actions"><button class="btn primary" type="button" onclick={close}>Close</button></div>
			</div>
		</div>
	{/key}
{/if}

<style>
	.wrap { position: fixed; inset: 0; z-index: 41; display: grid; place-items: center; padding: 24px; }
	.panel {
		width: min(440px, 100%);
		/* small dialogs size to their content under one shared cap, only the big sheets get a fixed height */
		max-height: min(85vh, 640px);
		display: flex;
		flex-direction: column;
		gap: 14px;
		padding: 20px 22px;
		overflow-y: auto;
	}
	.panel:focus-visible { outline: 2px solid var(--text-3); outline-offset: 3px; }
	.head { display: flex; align-items: flex-start; gap: 12px; }
	.badge { display: grid; place-items: center; flex: none; width: 36px; height: 36px; border-radius: 999px; background: var(--surface-2); border: 1px solid var(--border); color: var(--text-2); }
	.ttl { flex: 1; min-width: 0; }
	h2 { margin: 0; font-size: 1.05rem; line-height: 1.3; }
	.date { margin: 3px 0 0; font-size: var(--fs-xs); }
	.close {
		display: grid;
		place-items: center;
		flex: none;
		width: 32px;
		height: 32px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: 999px;
		color: var(--text-2);
		cursor: pointer;
		transition: color 0.2s ease;
	}
	.close:hover { color: var(--text); }
	.blk { display: flex; flex-direction: column; gap: 6px; padding: 12px 14px; border: 1px solid var(--border); border-radius: var(--radius); }
	/* the response is the point of the popup, so it sits on the raised surface and the original recedes */
	.resp { background: var(--surface-2); }
	.lab { font-size: var(--fs-xs); letter-spacing: 0.02em; }
	.msg { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 0.875rem; line-height: 1.5; }
	.reply { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.55; }
	.sign { margin: 4px 0 0; font-size: 0.85rem; }
	/* pinned to the bottom of the fixed-height panel */
	.actions { margin-top: auto; display: flex; justify-content: flex-end; }
	/* same phone cap as the bottom sheets */
	@media (max-width: 760px) {
		.panel { max-height: min(85dvh, calc(100dvh - 146px)); }
	}
</style>
