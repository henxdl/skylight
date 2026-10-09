<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import '../app.css';
	import '../motion.css';
	import { onMount } from 'svelte';
	import Cursor from '$lib/components/Cursor.svelte';
	import FeedbackPopup from '$lib/components/FeedbackPopup.svelte';
	import { cursorPref, loadCursorPref } from '$lib/cursorPref.svelte';
	let { children } = $props();

	onMount(loadCursorPref);
</script>

{@render children()}
<FeedbackPopup />
<!-- off by default, a device setting -->
{#if cursorPref.on}
	<Cursor />
{/if}
