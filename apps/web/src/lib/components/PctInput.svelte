<script lang="ts">
	// editable percent for the what-if tables, reports a number or null and never mutates itself
	import { round } from '@skylight/core';

	let {
		value,
		label = 'Percent',
		disabled = false,
		color,
		onchange
	}: { value: number | null; label?: string; disabled?: boolean; color?: string; onchange: (next: number | null) => void } = $props();

	// a stray extra zero shouldn't wreck the grade
	const MAX_PCT = 999;
	// what is being typed wins over the rounded value coming back, or "92.55" snaps to "92.6" mid-type
	let draft = $state<string | null>(null);
	const shown = $derived(draft ?? (value == null ? '' : String(round(value, 2))));

	function oninput(e: Event) {
		const raw = (e.currentTarget as HTMLInputElement).value;
		draft = raw;
		if (raw.trim() === '') return onchange(null);
		const p = Number(raw);
		if (Number.isFinite(p) && p >= 0 && p <= MAX_PCT) onchange(p);
	}
</script>

<span class="pi" class:off={disabled} style:color>
	<input class="num" type="number" min="0" max={MAX_PCT} step="any" inputmode="decimal" aria-label={label} placeholder="–" value={shown} {disabled} {oninput} onblur={() => (draft = null)} />
	<span class="faint">%</span>
</span>

<style>
	.pi { display: inline-flex; align-items: center; gap: 4px; }
	.pi.off { opacity: 0.5; }
	input { width: 72px; padding: 6px 8px; border-radius: 8px; border: 1px solid var(--border); background: var(--surface-2); color: inherit; font: inherit; text-align: right; transition: border-color 0.2s ease; }
	input:hover:not(:disabled) { border-color: var(--text-3); }
</style>
