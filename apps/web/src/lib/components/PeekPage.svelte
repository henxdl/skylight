<script lang="ts">
	// renders a tab's real page component for the swipe peek, flagged so pages can tell it from the live one
	import { setContext, type Component } from 'svelte';
	import { PEEK } from '$lib/peek';

	let { view: View }: { view: Component } = $props();

	setContext(PEEK, true);
</script>

<View />
