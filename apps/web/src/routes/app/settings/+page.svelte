<script lang="ts">
	import { applyTheme, readTheme, type Theme } from '$lib/theme';

	let theme = $state<Theme>('light');
	$effect(() => {
		theme = readTheme();
	});

	function setTheme(t: Theme) {
		theme = t;
		applyTheme(t);
	}
</script>

<h1>Settings</h1>
<h2>Appearance</h2>
<div class="seg">
	{#each [['light', 'Light'], ['dark', 'Dark']] as [v, label] (v)}
		<button class="btn" class:primary={theme === v} onclick={() => setTheme(v as Theme)}>{label}</button>
	{/each}
</div>
