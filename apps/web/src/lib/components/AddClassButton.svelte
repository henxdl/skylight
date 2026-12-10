<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { app } from '$lib/state.svelte';
</script>

<button class="addc" type="button" onclick={() => app.openAddClass()}>
	<span class="ic"><Icon name="plus" size={15} /></span>
	<span class="txt"><b>Add a class</b><span class="muted small">Dual credit or another class Skyward doesn't list</span></span>
</button>

<style>
	.addc {
		display: flex;
		align-items: center;
		gap: 12px;
		width: 100%;
		padding: 10px 14px;
		border: 1px dashed var(--border);
		border-radius: var(--radius);
		background: transparent;
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
		transition: border-color 0.2s ease, background 0.2s ease;
	}
	@media (hover: hover) { .addc:hover { border-color: var(--text-3); background: var(--surface); } }
	.addc:active { transform: scale(0.99); }
	.addc:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
	.ic { display: grid; place-items: center; flex: none; width: 28px; height: 28px; border-radius: 999px; background: var(--surface-2); border: 1px solid var(--border); color: var(--text-2); }
	.txt { display: flex; flex-direction: column; min-width: 0; }
	.small { font-size: var(--fs-sm); }
</style>
