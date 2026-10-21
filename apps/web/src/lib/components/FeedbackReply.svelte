<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	// popup for replies to your feedback, fetches its own, shows each once and marks it seen server-side
	import { tick } from 'svelte';
	import { fade, scale } from 'svelte/transition';
	import type { ReplyView } from '@skylight/core';
	import Icon from '$lib/components/Icon.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { loadReplies, markReplySeen } from '$lib/feedbackReplies';
	import { readGuestToken } from '$lib/guestToken';
	import { ms } from '$lib/motion';
	import { app } from '$lib/state.svelte';

	const LABEL: Record<ReplyView['category'], string> = { bug: 'Bug', idea: 'Idea', other: 'Other' };

	const fmtDay = (ms: number): string => new Date(ms).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });

	let queue = $state<ReplyView[]>([]);
	const pop = (node: Element) => scale(node, { start: 0.94, duration: ms(260) });

	let panel = $state<HTMLDivElement | null>(null);
	let sheet = $state<Sheet | null>(null);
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
		if (!queue.length) return;
		sheet?.reset();
		void tick().then(() => panel?.focus());
	}
	function onKeydown(e: KeyboardEvent) {
		if (cur && e.key === 'Escape') close();
	}
</script>

<svelte:window onkeydown={onKeydown} />

{#if cur}
	<Sheet bind:this={sheet} bind:panel onclose={close} labelledby="fbr-title" backMs={240} enter={pop} leave={pop}>
		<!-- local transition in {#key} in {#if} never plays on first show -->
		{#key cur.id}
			<div class="pane" in:fade={{ duration: ms(200) }}>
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
		{/key}
	</Sheet>
{/if}

<style>
	.pane { display: flex; flex-direction: column; flex: 1 0 auto; gap: 14px; }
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
	@media (max-width: 760px) {
		.close { display: none; }
	}
</style>
