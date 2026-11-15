<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script module lang="ts">
	let seq = 0;
</script>

<script lang="ts">
	// collapsible card, open by default so nothing is hidden before you ask
	import type { Snippet } from 'svelte';
	import Icon from '$lib/components/Icon.svelte';

	let {
		id,
		title,
		good = false,
		open = $bindable(true),
		children
	}: { id?: string; title: string; good?: boolean; open?: boolean; children?: Snippet } = $props();

	const bid = `fold-${++seq}`;
</script>

<div class="fold" class:open class:good>
	<h2 {id}>
		<button type="button" aria-expanded={open} aria-controls={bid} onclick={() => (open = !open)}>
			<span class="t">{title}</span>
			<span class="ic" aria-hidden="true"><Icon name="plus" size={18} /></span>
		</button>
	</h2>
	<div class="body" id={bid} inert={!open}>
		<div class="in prose">{@render children?.()}</div>
	</div>
</div>

<style>
	.fold {
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		transition: border-color 0.2s ease;
	}
	.fold:hover { border-color: var(--text-3); }
	.fold.good.open { border-color: color-mix(in srgb, var(--good) 40%, var(--border)); }
	h2 { margin: 0; font-size: inherit; }
	button {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		width: 100%;
		padding: 16px 18px;
		border: 0;
		background: none;
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
		border-radius: var(--radius);
	}
	.t { font-size: 1.15rem; font-weight: 700; letter-spacing: var(--ls-md); }
	.ic { flex: none; display: grid; color: var(--text-3); transition: rotate 0.3s cubic-bezier(0.2, 0.8, 0.2, 1); }
	.open .ic { rotate: 45deg; }
	button:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
	/* grid rows 0fr -> 1fr animates height without measuring */
	.body { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 0.35s cubic-bezier(0.2, 0.8, 0.2, 1); }
	.open .body { grid-template-rows: 1fr; }
	.in { overflow: hidden; min-height: 0; padding: 0 18px; }
	.open .in { padding-bottom: 18px; }
	@media (prefers-reduced-motion: reduce) {
		.body, .ic, .fold { transition: none; }
	}
</style>
