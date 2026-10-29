<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	// small centered popup for the class tools, sits over the class sheet and eats its own keys and scrolling
	import { tick, type Snippet } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { scale } from 'svelte/transition';
	import Icon from '$lib/components/Icon.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { ms } from '$lib/motion';

	let { title, onclose, children }: { title: string; onclose: () => void; children: Snippet } = $props();

	let panel = $state<HTMLDivElement | null>(null);
	void tick().then(() => panel?.focus());

	function onkeydown(e: KeyboardEvent) {
		if (e.key !== 'Escape') return;
		e.stopPropagation();
		onclose();
	}
	const pop = (node: Element) => scale(node, { duration: ms(220), start: 0.94, easing: cubicOut });
</script>

<Sheet bind:panel {onclose} label={title} {onkeydown} z={61} pad="18px 20px 16px" phonePad="4px 20px calc(12px + env(safe-area-inset-bottom, 0px))" enter={pop} leave={pop}>
	<div class="head">
		<h2>{title}</h2>
		<button class="close" type="button" onclick={onclose} aria-label="Close"><Icon name="x" size={16} /></button>
	</div>
	{@render children()}
</Sheet>

<style>
	.head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
	h2 { margin: 0; font-size: 1.05rem; }
	.close { display: grid; place-items: center; flex: none; width: 30px; height: 30px; background: var(--surface-2); border: 1px solid var(--border); border-radius: 999px; color: var(--text-2); cursor: pointer; transition: color 0.2s ease; }
	.close:hover { color: var(--text); }
	@media (max-width: 760px) {
		.close { display: none; }
	}
</style>
