<script lang="ts">
	import '../app.css';
	import '../motion.css';
	import FeedbackPopup from '$lib/components/FeedbackPopup.svelte';
	let { children } = $props();
</script>

{@render children()}
<FeedbackPopup />
