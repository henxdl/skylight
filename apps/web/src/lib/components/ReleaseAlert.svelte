<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	// popup for the latest release note, fetches its own and marks it seen server-side on close
	import { backOut, cubicIn } from 'svelte/easing';
	import type { ReleaseView } from '@skylight/core';
	import Icon from '$lib/components/Icon.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { ms } from '$lib/motion';
	import { app, apiCall } from '$lib/state.svelte';

	const fmtDay = (ms: number): string => new Date(ms).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });

	let got = $state<ReleaseView | null>(null);
	const cur = $derived(got && app.popup === 'release' ? got : null);
	let checkedFor: string | null = null;

	// once per sign-in, a guest or signed-out state has nothing to fetch
	$effect(() => {
		const id = app.account?.username ?? null;
		if (!id) {
			checkedFor = null;
			got = null;
			return;
		}
		if (checkedFor === id) return;
		checkedFor = id;
		apiCall<{ release: ReleaseView | null }>('GET', '/app/api/releases')
			.then((r) => {
				got = r.release;
			})
			.catch(() => {
				/* best-effort, it still shows on the next load */
			});
	});

	// unseen server-side until closed, so a session that can't show it shows it next time
	$effect(() => {
		if (got && app.popup !== 'release') app.claimPopup('release');
	});

	function pop(_node: Element) {
		return {
			duration: ms(380),
			easing: backOut,
			css: (t: number, u: number) => `opacity: ${Math.min(1, t * 2)}; transform: translateY(${u * 22}px) scale(${0.88 + 0.12 * t})`
		};
	}
	function away(_node: Element) {
		return {
			duration: ms(200),
			easing: cubicIn,
			css: (t: number, u: number) => `opacity: ${t}; transform: translateY(${u * 10}px) scale(${0.96 + 0.04 * t})`
		};
	}

	function close() {
		if (!cur) return;
		got = null;
		app.releasePopup('release');
		// fire and forget, if it fails the popup just comes back next load
		apiCall('POST', '/app/api/releases/seen').catch(() => {});
	}
</script>

{#if cur}
	<Sheet onclose={close} labelledby="rel-title" z={41} backMs={240} gap="14px" enter={pop} leave={away}>
		<div class="head">
			<span class="badge" aria-hidden="true"><Icon name="message" size={18} /></span>
			<div class="ttl">
				<h2 id="rel-title">{cur.title}</h2>
				<p class="date faint">{fmtDay(cur.createdAt)}</p>
			</div>
			<button class="close" type="button" onclick={close} aria-label="Close"><Icon name="x" size={18} /></button>
		</div>
		<p class="body">{cur.body}</p>
		<div class="actions"><button class="btn primary" type="button" onclick={close}>Close</button></div>
	</Sheet>
{/if}

<style>
	.head { display: flex; align-items: flex-start; gap: 12px; }
	.badge { display: grid; place-items: center; flex: none; width: 36px; height: 36px; border-radius: 999px; background: var(--surface-2); border: 1px solid var(--border); color: var(--text-2); }
	.ttl { flex: 1; min-width: 0; }
	h2 { margin: 0; font-size: 1.05rem; line-height: 1.3; overflow-wrap: anywhere; }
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
	.body { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.55; }
	/* pinned to the bottom of the fixed-height panel */
	.actions { margin-top: auto; display: flex; justify-content: flex-end; }
	@media (max-width: 760px) {
		.close { display: none; }
	}
</style>
