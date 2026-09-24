<script lang="ts">
	import { app } from '$lib/state.svelte';
	import { readTheme } from '$lib/theme';
	import { THEMES, type Theme } from '$lib/themes';

	let { onpick }: { onpick?: (t: Theme) => void } = $props();

	let current = $state<Theme>('dark');
	$effect(() => {
		current = readTheme();
	});

	const GROUPS = [
		{ id: 'top', label: null },
		{ id: 'dark', label: 'More dark' },
		{ id: 'light', label: 'More light' }
	] as const;

	function pick(t: Theme) {
		current = t;
		app.setTheme(t);
		onpick?.(t);
	}
</script>

<div class="themes" role="radiogroup" aria-label="Theme">
	{#each GROUPS as g (g.id)}
		{#if g.label}<p class="gl">{g.label}</p>{/if}
		<div class="grid">
			{#each THEMES.filter((t) => t.group === g.id) as t (t.id)}
				<button
					class="th"
					class:on={current === t.id}
					type="button"
					role="radio"
					aria-checked={current === t.id}
					onclick={() => pick(t.id)}
				>
					<span class="pv" style:background={t.swatch[0]} aria-hidden="true">
						<i style:background={t.swatch[1]}></i>
						<b style:background={t.swatch[1]}></b>
					</span>
					<span class="nm">{t.label}</span>
				</button>
			{/each}
		</div>
	{/each}
</div>

<style>
	.themes { display: flex; flex-direction: column; gap: 8px; }
	.gl { margin: 6px 0 0; font-size: var(--fs-xs); letter-spacing: var(--ls-xs); font-weight: 600; color: var(--text-3); }
	.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: 8px; }
	.th {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 6px;
		border-radius: 12px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		cursor: pointer;
		text-align: left;
		transition:
			border-color 0.2s ease,
			transform 0.2s ease;
	}
	.th:hover { border-color: var(--text-3); }
	.th:active { transform: scale(0.97); }
	.th.on { border-color: var(--text); box-shadow: 0 0 0 1px var(--text); }
	.th:focus-visible { outline: 2px solid var(--text-3); outline-offset: 2px; }
	/* mini page: a bar and a line in the theme's own text colour on its own background */
	.pv {
		position: relative;
		display: block;
		height: 34px;
		border-radius: 8px;
		border: 1px solid var(--border);
	}
	.pv i, .pv b { position: absolute; left: 8px; height: 4px; border-radius: 2px; }
	.pv i { top: 9px; width: 55%; }
	.pv b { top: 19px; width: 30%; opacity: 0.45; }
	.nm { font-size: 0.78rem; font-weight: 600; padding: 0 2px 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

	@media (max-width: 420px) {
		.grid { grid-template-columns: repeat(3, 1fr); }
	}
</style>
