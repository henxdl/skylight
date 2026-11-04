<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import '../app.css';
	import '../motion.css';
	import { onMount } from 'svelte';
	import Cursor from '$lib/components/Cursor.svelte';
	import DopamineBackground from '$lib/components/DopamineBackground.svelte';
	import DopaminePopup from '$lib/components/DopaminePopup.svelte';
	import FeedbackPopup from '$lib/components/FeedbackPopup.svelte';
	import { cursorPref, loadCursorPref } from '$lib/cursorPref.svelte';
	import { dopamineKey, loadDopamine } from '$lib/dopamine.svelte';
	import { applyMotion } from '$lib/motion';
	let { children } = $props();

	onMount(() => {
		loadCursorPref();
		loadDopamine();
		applyMotion();
	});
</script>

<svelte:window onkeydown={dopamineKey} />

<DopamineBackground />
{@render children()}
<FeedbackPopup />
<DopaminePopup />
<!-- off by default, a device setting -->
{#if cursorPref.on}
	<Cursor />
{/if}
