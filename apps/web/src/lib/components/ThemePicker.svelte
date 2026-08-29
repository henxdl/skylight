<script lang="ts">
	import { app } from '$lib/state.svelte';
	import { readTheme } from '$lib/theme';
	import { THEMES, type Theme } from '$lib/themes';

	let { onpick }: { onpick?: (t: Theme) => void } = $props();

	let current = $state<Theme>('dark');
	$effect(() => {
		current = readTheme();
	});

	function pick(t: Theme) {
		current = t;
		app.setTheme(t);
		onpick?.(t);
	}
</script>

<div class="themes" role="radiogroup" aria-label="Theme">
	{#each THEMES as t (t.id)}
		<button
			class="btn"
			class:primary={current === t.id}
			type="button"
			role="radio"
			aria-checked={current === t.id}
			onclick={() => pick(t.id)}
		>
			<span
				class="swatch"
				style:background="linear-gradient(135deg, {t.swatch[0]} 50%, {t.swatch[1]} 50%)"
				aria-hidden="true"
			></span>{t.label}
		</button>
	{/each}
</div>

<style>
	.themes {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(132px, 1fr));
		gap: 8px;
	}
	.themes .btn { justify-content: flex-start; padding: 8px 12px; font-size: 0.85rem; }
	.swatch {
		width: 18px;
		height: 18px;
		border-radius: 50%;
		border: 1px solid var(--border);
		flex: none;
	}

	@media (max-width: 420px) {
		.themes { grid-template-columns: repeat(3, 1fr); }
	}
</style>
