<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	// percent or letter grade for an added class, reports a number or null and never mutates itself
	import { readGrade } from '$lib/derive';

	let { value, label, onchange }: { value: number | null; label: string; onchange: (next: number | null) => void } = $props();

	let draft = $state<string | null>(null);
	const shown = $derived(draft ?? (value == null ? '' : String(value)));
	const bad = $derived(draft != null && readGrade(draft) === undefined);

	function oninput(e: Event) {
		draft = (e.currentTarget as HTMLInputElement).value;
		const v = readGrade(draft);
		if (v !== undefined) onchange(v);
	}
</script>

<input class="gf num" class:bad type="text" inputmode="decimal" maxlength="6" autocomplete="off" aria-label={label} aria-invalid={bad} placeholder="–" value={shown} {oninput} onblur={() => (draft = null)} />

<style>
	.gf { width: 64px; padding: 6px 8px; border-radius: var(--radius-sm); border: 1px solid var(--border); background: var(--surface-2); color: inherit; font: inherit; text-align: right; transition: border-color 0.2s ease; }
	.gf:hover { border-color: var(--text-3); }
	.gf:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
	.gf.bad { border-color: var(--bad); }
	/* ios zooms the page into any focused field under 16px */
	@media (max-width: 760px) { .gf { font-size: var(--fs-md); } }
</style>
