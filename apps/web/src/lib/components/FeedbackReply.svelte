<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	// popup for replies to your feedback, fetches its own, shows each once and marks it seen server-side
	import { tick } from 'svelte';
	import { fade, scale } from 'svelte/transition';
	import type { ReplyView } from '@skylight/core';
	import Icon from '$lib/components/Icon.svelte';
	import { ms } from '$lib/motion';
	import { app, apiCall } from '$lib/state.svelte';

	const LABEL: Record<ReplyView['category'], string> = { bug: 'Bug', idea: 'Idea', other: 'Other' };

	let queue = $state<ReplyView[]>([]);
	let panel = $state<HTMLDivElement | null>(null);
	const cur = $derived(queue[0] ?? null);
	let checkedFor: string | null = null;

	// once per sign-in, a guest or signed-out state has nothing to fetch
	$effect(() => {
		const id = app.account?.username ?? null;
		if (!id) {
			checkedFor = null;
			queue = [];
			return;
		}
		if (checkedFor === id) return;
		checkedFor = id;
		apiCall<{ replies: ReplyView[] }>('GET', '/app/api/feedback')
			.then((r) => {
				queue = r.replies.filter((x) => !x.seen);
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
		apiCall('POST', `/app/api/feedback/${r.id}/seen`).catch(() => {});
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
					<h2 id="fbr-title">The Skylight team has responded to your feedback</h2>
					<button class="close" type="button" onclick={close} aria-label="Close"><Icon name="x" size={18} /></button>
				</div>
				<p class="reply">{cur.reply}</p>
				<div class="orig">
					<span class="lab faint">Your {LABEL[cur.category].toLowerCase()}</span>
					<p class="msg muted">{cur.message}</p>
				</div>
				<div class="actions"><button class="btn primary" type="button" onclick={close}>Got it</button></div>
			</div>
		</div>
	{/key}
{/if}

<style>
	.wrap { position: fixed; inset: 0; z-index: 41; display: grid; place-items: center; padding: 24px; }
	.panel {
		width: min(440px, 100%);
		max-height: min(85vh, 640px);
		display: flex;
		flex-direction: column;
		gap: 14px;
		padding: 20px 22px;
		overflow-y: auto;
	}
	.panel:focus-visible { outline: 2px solid var(--text-3); outline-offset: 3px; }
	.head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
	h2 { margin: 0; font-size: 1.05rem; line-height: 1.3; }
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
	}
	.close:hover { color: var(--text); }
	.reply { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.5; }
	.orig { padding: 10px 12px; border-left: 2px solid var(--border); background: var(--surface-2); border-radius: 0 8px 8px 0; }
	.lab { font-size: var(--fs-xs); }
	.msg { margin: 4px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 0.85rem; line-height: 1.45; }
	.actions { display: flex; justify-content: flex-end; }
</style>
