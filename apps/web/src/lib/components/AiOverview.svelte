<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { isPeek } from '$lib/peek';
	import { app, apiCall, ApiError } from '$lib/state.svelte';

	let { digest }: { digest: string } = $props();

	let text = $state('');
	let busy = $state(false);
	let err = $state('');
	const cache = new Map<string, string>();
	const peek = isPeek();
	const KEY = 'skylight:overview';
	const remembered = (): { digest: string; text: string } | null => {
		try {
			return JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
		} catch {
			return null;
		}
	};

	async function generate(d: string) {
		try {
			const r = await apiCall<{ text: string | null }>('POST', '/app/api/overview', { digest: d });
			if (r.text == null) return;
			cache.set(d, r.text);
			try {
				sessionStorage.setItem(KEY, JSON.stringify({ digest: d, text: r.text }));
			} catch {
				// safari private mode throws on sessionStorage writes
			}
			if (d === digest) text = r.text;
		} catch (e) {
			// best-effort, a transient failure shouldn't kill the feature
			if (d === digest)
				err =
					e instanceof ApiError && e.status === 429
						? "You've hit the hourly limit for this. It'll be back in a bit."
						: "Couldn't put together a summary right now.";
		} finally {
			// a stale call must not clear the newer request's skeleton
			if (d === digest) busy = false;
		}
	}

	$effect(() => {
		const d = digest;
		if (!app.features.ai) return;
		const mem = remembered();
		const hit = cache.get(d) ?? (mem?.digest === d ? mem.text : null);
		if (hit) {
			text = hit;
			err = '';
			busy = false;
			return;
		}
		if (peek) return;
		// skeleton shows right away, through the sync too, not only once the debounced call starts
		text = '';
		err = '';
		busy = true;
		if (app.syncing || app.signingIn) return;
		const t = setTimeout(() => void generate(d), 400);
		return () => clearTimeout(t);
	});
</script>

{#if app.features.ai && (text || busy || err)}
	<div class="ai">
		{#if text}
			<p class="out fade-in"><Icon name="spark" size={15} /> <span>{text}</span></p>
		{:else if err}
			<p class="out faint"><Icon name="spark" size={15} /> <span>{err}</span></p>
		{:else}
			<p class="out"><Icon name="spark" size={15} /> <i class="skeleton line"></i></p>
		{/if}
	</div>
{/if}

<style>
	.ai { margin-top: 10px; padding-top: 10px; border-top: 1px dashed var(--border); font-size: var(--fs-sm); }
	.out { margin: 0; display: flex; gap: 7px; align-items: flex-start; line-height: 1.45; color: var(--text-2); }
	.out :global(svg) { flex: none; margin-top: 2px; }
	.out span { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
	/* 1em bar plus 0.225em either side is one text line box (1.45em), the height a one-line overview lands at */
	.line { display: block; flex: none; height: 1em; width: 70%; margin: 0.225em 0; border-radius: var(--radius-sm); }
</style>
