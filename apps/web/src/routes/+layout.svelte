<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import '../app.css';
	import '../motion.css';
	import FeedbackPopup from '$lib/components/FeedbackPopup.svelte';
	let { children } = $props();
</script>

{@render children()}
<FeedbackPopup />
