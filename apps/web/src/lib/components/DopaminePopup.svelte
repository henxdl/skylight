<script lang="ts">
	// shows right after the word unlocks dopamine mode, picks which video plays
	import { tick } from 'svelte';
	import { scale } from 'svelte/transition';
	import Icon from '$lib/components/Icon.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { CLIPS, closePicker, dopamine, pickClip, type Clip } from '$lib/dopamine.svelte';
	import { ms } from '$lib/motion';

	const open = $derived(dopamine.on && dopamine.picking);

	const pop = (node: Element) => scale(node, { start: 0.94, duration: ms(260) });

	let panel = $state<HTMLDivElement | null>(null);
	let opener: HTMLElement | null = null;

	function close() {
		closePicker();
		opener?.focus();
		opener = null;
	}

	function pick(c: Clip) {
		pickClip(c);
		close();
	}

	function onKeydown(e: KeyboardEvent) {
		if (open && e.key === 'Escape') close();
	}

	$effect(() => {
		if (!open) return;
		opener = document.activeElement as HTMLElement | null;
		void tick().then(() => panel?.focus());
	});
</script>

<svelte:window onkeydown={onKeydown} />

{#if open}
	<Sheet bind:panel onclose={close} labelledby="dop-title" describedby="dop-desc" backMs={240} enter={pop} leave={pop}>
		<div class="head">
			<div>
				<h2 id="dop-title">Dopamine mode activated</h2>
				<p class="muted" id="dop-desc">Pick what plays in the background. Type the word again to turn it off.</p>
			</div>
			<button class="close" type="button" onclick={close} aria-label="Close"><Icon name="x" size={18} /></button>
		</div>
		<div class="opts" role="radiogroup" aria-label="Background video">
			{#each CLIPS as c (c.id)}
				<button
					class="opt"
					class:on={dopamine.clip === c.id}
					type="button"
					role="radio"
					aria-checked={dopamine.clip === c.id}
					onclick={() => pick(c.id)}>{c.label}</button
				>
			{/each}
		</div>
	</Sheet>
{/if}

<style>
	.head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
	}
	h2 { margin: 0; font-size: 1.1rem; }
	.head p { margin: 3px 0 0; font-size: 0.85rem; }
	.close {
		display: grid;
		place-items: center;
		flex: none;
		width: 32px;
		height: 32px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: 999px;
		color: var(--text-2);
		cursor: pointer;
	}
	.close:hover { color: var(--text); }
	.opts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 16px; }
	.opt {
		padding: 12px 10px;
		border-radius: 12px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		font-size: 0.88rem;
		font-weight: 600;
		cursor: pointer;
		transition:
			border-color 0.2s ease,
			transform 0.2s ease;
	}
	.opt:hover { border-color: var(--text-3); }
	.opt:active { transform: scale(0.97); }
	.opt.on { border-color: var(--text); box-shadow: 0 0 0 1px var(--text); }
	.opt:focus-visible { outline: 2px solid var(--text-3); outline-offset: 2px; }
	@media (max-width: 760px) {
		.close { display: none; }
	}
	:global(:root[data-motion='reduce']) .opt { transition: none; }
	:global(:root[data-motion='reduce']) .opt:active { transform: none; }
</style>
