<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	let { value = 0, label = '' }: { value?: number; label?: string } = $props();
	const pct = $derived(Math.max(0, Math.min(100, Math.round(value * 100))));
</script>

<div class="wrap" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={pct} aria-label={label || 'Progress'}>
	<div class="bar" class:full={pct === 100} style:width="{Math.max(4, pct)}%"></div>
</div>
{#if label}<p class="label" aria-live="polite">{label}</p>{/if}

<style>
	.wrap { height: 6px; border-radius: 999px; background: var(--surface-2); overflow: hidden; }
	.bar { height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--text-3), var(--accent), var(--text-3)); background-size: 200% 100%; transition: width 0.6s cubic-bezier(0.3, 0.8, 0.3, 1); animation: shimmer 1.6s linear infinite; }
	.bar.full { animation: none; }
	.label { margin: 8px 0 0; font-size: 0.82rem; color: var(--text-2); text-align: center; animation: fade 0.3s ease both; }
</style>
