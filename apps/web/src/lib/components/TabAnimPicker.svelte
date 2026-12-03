<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	// dev-only switcher for the tab transition concepts
	import { TAB_ANIMS, type TabAnimId } from '$lib/tabAnim';

	let { value, onchange }: { value: TabAnimId; onchange: (next: TabAnimId) => void } = $props();

	const ids = Object.keys(TAB_ANIMS) as TabAnimId[];
</script>

<div class="tap" role="radiogroup" aria-label="Tab animation">
	<span class="lab">{TAB_ANIMS[value].label}</span>
	{#each ids as id (id)}
		<button
			type="button"
			role="radio"
			aria-checked={value === id}
			class:on={value === id}
			title={TAB_ANIMS[id].label}
			onclick={() => onchange(id)}>{id}</button
		>
	{/each}
</div>

<style>
	.tap {
		position: fixed;
		right: max(12px, env(safe-area-inset-right, 0px));
		bottom: calc(96px + env(safe-area-inset-bottom, 0px));
		z-index: 70;
		display: flex;
		align-items: center;
		gap: 2px;
		padding: 4px;
		border: 1px solid var(--border);
		border-radius: 999px;
		background: var(--surface);
		box-shadow: var(--shadow);
		font-size: var(--fs-xs);
	}
	.lab {
		padding: 0 8px;
		color: var(--text-3);
	}
	button {
		width: 28px;
		height: 28px;
		border: 0;
		border-radius: 999px;
		background: none;
		color: var(--text-2);
		font: inherit;
		font-weight: 600;
		cursor: pointer;
		transition:
			background-color 0.2s ease,
			color 0.2s ease;
	}
	button.on {
		background: var(--accent);
		color: var(--accent-text);
	}
	button:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
</style>
