<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { app, apiCall } from '$lib/state.svelte';

	let { digest }: { digest: string } = $props();

	let text = $state('');
	let busy = $state(false);

	async function generate(d: string) {
		busy = true;
		try {
			const r = await apiCall<{ text: string }>('POST', '/app/api/overview', { digest: d });
			if (d === digest) text = r.text;
		} catch {
			// best-effort, just show nothing if the model call fails
		} finally {
			busy = false;
		}
	}

	$effect(() => {
		const d = digest;
		if (!app.features.ai || app.syncing || app.signingIn) return;
		const t = setTimeout(() => void generate(d), 400);
		return () => clearTimeout(t);
	});
</script>

{#if app.features.ai && (text || busy)}
	<div class="ai">
		{#if text}
			<p class="out fade"><Icon name="spark" size={15} /> <span>{text}</span></p>
		{:else}
			<p class="out"><Icon name="spark" size={15} /> <i class="skeleton line"></i></p>
		{/if}
	</div>
{/if}

<style>
	.ai { margin-top: 10px; padding-top: 10px; border-top: 1px dashed var(--border); font-size: 0.85rem; }
	.out { margin: 0; display: flex; gap: 7px; align-items: flex-start; line-height: 1.45; color: var(--text-2); }
	.out :global(svg) { flex: none; margin-top: 2px; }
	.out span { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
	.line { display: block; height: 1em; width: 70%; margin-top: 0.25em; border-radius: 6px; }
</style>
