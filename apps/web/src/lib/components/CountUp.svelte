<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script module lang="ts">
	// last value per id this session, a remount starts there so only a change animates
	const seen = new Map<string, number>();
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { Tween } from 'svelte/motion';
	import { cubicOut } from 'svelte/easing';
	import { ms } from '$lib/motion';
	import { isPeek } from '$lib/peek';

	let {
		value,
		decimals = 1,
		suffix = '',
		fallback = '–',
		duration = 800,
		id
	}: { value: number | null | undefined; decimals?: number; suffix?: string; fallback?: string; duration?: number; id?: string } = $props();

	const peek = isPeek();
	const start = untrack(() => (id ? (seen.get(id) ?? (peek ? value : null)) : null) ?? 0);
	const t = new Tween(start, { duration: ms(untrack(() => duration)), easing: cubicOut });
	$effect(() => {
		if (value == null) return;
		t.target = value;
		if (id) seen.set(id, value);
	});
</script>

{#if value == null}{fallback}{:else}{t.current.toFixed(decimals)}{suffix}{/if}
