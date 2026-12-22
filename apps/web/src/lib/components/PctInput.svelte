<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	// editable percent for the what-if tables, reports a number or null and never mutates itself
	import { round } from '@skylight/core';

	let {
		value,
		label = 'Score in percent',
		disabled = false,
		color,
		ghost = false,
		onchange
	}: { value: number | null; label?: string; disabled?: boolean; color?: string; ghost?: boolean; onchange: (next: number | null) => void } = $props();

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

<span class="pi" class:off={disabled && !ghost} class:ghost style:color>
	<input class="num" type="number" min="0" max={MAX_PCT} step="any" inputmode="decimal" aria-label={label} placeholder="–" value={shown} disabled={disabled && !ghost} readonly={ghost} tabindex={ghost ? -1 : undefined} {oninput} onblur={() => (draft = null)} />
	<span class="faint">%</span>
</span>

<style>
	.pi { display: inline-flex; align-items: center; gap: 4px; }
	.pi.off { opacity: 0.5; }
	input { width: 72px; padding: 6px 8px; border-radius: var(--radius-sm); border: 1px solid var(--border); background: var(--surface-2); color: inherit; font: inherit; text-align: right; transition: border-color 0.2s ease; }
	/* ghost: plain text in the same box so toggling never resizes the row */
	.ghost input { border-color: transparent; background: transparent; pointer-events: none; appearance: textfield; -moz-appearance: textfield; transition: border-color 0.2s ease, background-color 0.2s ease; }
	.ghost input::-webkit-inner-spin-button, .ghost input::-webkit-outer-spin-button { -webkit-appearance: none; }
	.pi:not(.ghost) input { transition: border-color 0.25s ease 0.3s, background-color 0.25s ease 0.3s; }
	input:hover:not(:disabled):not([readonly]) { border-color: var(--text-3); }
	@media (max-width: 760px) {
		/* ios zooms the page into any focused field under 16px */
		.pi:not(.ghost) input { font-size: var(--fs-md); appearance: textfield; -moz-appearance: textfield; }
		input::-webkit-inner-spin-button, input::-webkit-outer-spin-button { -webkit-appearance: none; }
	}
</style>
