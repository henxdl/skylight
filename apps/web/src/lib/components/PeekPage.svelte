<script lang="ts">
	// renders a page's real component under or beside the live one during a swipe, flagged so pages can tell it from the live one
	import { setContext, untrack, type Component } from 'svelte';
	import { PEEK, PEEK_LIST } from '$lib/peek';

	let { view: View, list = false }: { view: Component; list?: boolean } = $props();

	setContext(PEEK, true);
	setContext(PEEK_LIST, untrack(() => list));
</script>

<View />
