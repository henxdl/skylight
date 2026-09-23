<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { Tween } from 'svelte/motion';
	import { cubicOut } from 'svelte/easing';
	import { ms } from '$lib/motion';

	let { value, decimals = 1, suffix = '', fallback = '–' }: { value: number | null | undefined; decimals?: number; suffix?: string; fallback?: string } = $props();

	const t = new Tween(0, { duration: ms(800), easing: cubicOut });
	$effect(() => {
		if (value != null) t.target = value;
	});
</script>

{#if value == null}{fallback}{:else}{t.current.toFixed(decimals)}{suffix}{/if}
