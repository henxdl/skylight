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
	function step(d: 1 | -1) {
		draft = null;
		onchange(Math.min(MAX_PCT, Math.max(0, round((value ?? 0) + d, 2))));
	}
	// sized to what it holds, "100" at the least, so short grades don't sit in a wide empty box
	const chars = $derived(Math.max(3, shown.replace('.', '').length + (shown.includes('.') ? 0.4 : 0)));
</script>

<span class="pi" class:off={disabled && !ghost} class:ghost style:color>
	<input class="num" type="number" min="0" max={MAX_PCT} step="any" inputmode="decimal" aria-label={label} placeholder="–" value={shown} disabled={disabled && !ghost} readonly={ghost} tabindex={ghost ? -1 : undefined} style:--ch={chars} {oninput} onblur={() => (draft = null)} />
	<span class="faint">%</span>
	<!-- the arrow keys already step, these are for the mouse so they stay out of the tab order -->
	<span class="stp" aria-hidden="true">
		<button type="button" tabindex="-1" disabled={disabled || ghost} aria-label="Up" onclick={() => step(1)}><svg viewBox="0 0 10 6" width="9" height="6"><path d="M1 5l4-4 4 4" /></svg></button>
		<button type="button" tabindex="-1" disabled={disabled || ghost} aria-label="Down" onclick={() => step(-1)}><svg viewBox="0 0 10 6" width="9" height="6"><path d="M1 1l4 4 4-4" /></svg></button>
	</span>
</span>

<style>
	.pi { display: inline-flex; align-items: center; gap: 2px; }
	.pi.off { opacity: 0.5; }
	input { width: calc(var(--ch) * 1ch + 18px); padding: 6px 8px; border-radius: var(--radius-sm); border: 1px solid var(--border); background: var(--surface-2); color: inherit; font: inherit; text-align: right; transition: border-color 0.2s ease; }
	/* ghost: plain text in the same box so toggling never resizes the row, the number hugs its % until the box draws in */
	.pi.ghost input { padding-right: 0; border-color: transparent; background: transparent; pointer-events: none; transition: border-color 0.2s ease, background-color 0.2s ease, padding-right 0.2s ease; }
	/* the native spinners sat inside the box and ate half of it, .stp replaces them outside */
	input { appearance: textfield; -moz-appearance: textfield; }
	input::-webkit-inner-spin-button, input::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
	.stp { display: none; flex-direction: column; gap: 1px; }
	.stp button {
		display: grid;
		place-items: center;
		width: 16px;
		height: 13px;
		padding: 0;
		border: 0;
		border-radius: 3px;
		background: none;
		color: var(--text-3);
		cursor: pointer;
		transition: color 0.2s ease, background-color 0.2s ease;
	}
	.stp button:hover:not(:disabled) { color: var(--text); background: var(--surface-2); }
	.stp path { fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
	/* kept in place but unseen while ghosted, so switching what-if on doesn't shift the row */
	.ghost .stp { visibility: hidden; }
	@media (hover: hover) and (pointer: fine) {
		.stp { display: flex; }
	}
	.pi:not(.ghost) input { transition: border-color 0.25s ease 0.3s, background-color 0.25s ease 0.3s, padding-right 0.25s cubic-bezier(0.3, 1.25, 0.5, 1) 0.3s; }
	input:hover:not(:disabled):not([readonly]) { border-color: var(--text-3); }
	@media (max-width: 760px) {
		/* ios zooms the page into any focused field under 16px */
		.pi:not(.ghost) input { font-size: var(--fs-md); }
	}
</style>
