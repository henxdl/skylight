<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script module lang="ts">
	let seq = 0;
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import { haptic } from '$lib/haptics';
	import { ms, reducedMotion } from '$lib/motion';

	let {
		checked = false,
		label,
		disabled = false,
		busy = false,
		onchange,
		children
	}: {
		// fully controlled, this component never flips it itself, only calls onchange
		checked?: boolean;
		label: string;
		disabled?: boolean;
		busy?: boolean;
		onchange?: (next: boolean) => void;
		children?: Snippet;
	} = $props();

	const uid = `tgl-${++seq}`;

	let bump = $state(false);
	let timer: ReturnType<typeof setTimeout> | null = null;

	function fire() {
		if (disabled || busy) return;
		if (!reducedMotion()) {
			bump = true;
			if (timer) clearTimeout(timer);
			timer = setTimeout(() => (bump = false), 320);
		}
		haptic('tap');
		onchange?.(!checked);
	}
</script>

<div class="tgl" class:off={disabled}>
	<span class="txt">
		<label class="lab" id="{uid}-l" for={uid}>{label}</label>
		{#if children}<em class="desc" id="{uid}-d">{@render children()}</em>{/if}
	</span>
	<button
		id={uid}
		type="button"
		role="switch"
		class="sw"
		class:on={checked}
		class:bump
		aria-checked={checked}
		aria-labelledby="{uid}-l"
		aria-describedby={children ? `${uid}-d` : undefined}
		aria-busy={busy || undefined}
		disabled={disabled || busy}
		onclick={fire}
	>
		<span class="knob" class:bump>
			{#if busy}<span class="spin" style:animation-duration="{ms(700)}ms"></span>{/if}
		</span>
	</button>
</div>

<style>
	.tgl {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 16px;
		min-width: 0;
	}
	.txt { display: block; min-width: 0; }
	.lab { display: block; font-size: var(--fs-base); color: var(--text); cursor: pointer; }
	.off .lab { color: var(--text-2); cursor: default; }
	.desc {
		display: block;
		margin-top: 3px;
		font-style: normal;
		font-size: var(--fs-sm);
		line-height: 1.45;
		color: var(--text-3);
	}

	.sw {
		position: relative;
		flex: none;
		width: 46px;
		height: 27px;
		margin-top: 1px;
		padding: 0;
		box-sizing: border-box;
		border: 1px solid var(--border);
		border-radius: 999px;
		background: var(--surface-2);
		cursor: pointer;
		transition: background-color 0.25s ease, border-color 0.25s ease, opacity 0.2s ease;
	}
	/* bigger touch target than the visible track */
	.sw::after { content: ''; position: absolute; inset: -9px -6px; border-radius: 999px; }
	.sw.on { background: var(--accent); border-color: var(--accent); }
	.sw:hover:not(:disabled) { border-color: var(--text-3); }
	.sw.on:hover:not(:disabled) { border-color: var(--accent); }
	.sw:focus-visible { outline: 2px solid var(--text-3); outline-offset: 3px; }
	.sw:disabled { opacity: 0.5; cursor: default; }

	.knob {
		position: absolute;
		top: 2px;
		left: 2px;
		width: 21px;
		height: 21px;
		border-radius: 999px;
		background: var(--text-3);
		/* bigger overshoot than a plain ease, rides past the end before settling */
		transition: transform 0.3s cubic-bezier(0.34, 1.25, 0.5, 1), width 0.18s ease, background-color 0.25s ease, scale 0.36s cubic-bezier(0.3, 1.4, 0.5, 1);
	}
	/* shows while the change is in flight, ms(0) under reduced motion leaves it a static ring */
	.spin {
		position: absolute;
		inset: 4px;
		box-sizing: border-box;
		border: 2px solid var(--surface-2);
		border-top-color: transparent;
		border-radius: 999px;
		animation: tgl-spin linear infinite;
	}
	.sw.on .spin { border-color: var(--accent); border-top-color: transparent; }
	@keyframes tgl-spin { to { transform: rotate(360deg); } }
	.sw.on .knob { transform: translateX(19px); background: var(--accent-text); }

	.sw:active:not(:disabled) .knob { width: 26px; }
	.sw.on:active:not(:disabled) .knob { transform: translateX(14px); }

	@keyframes tgl-bump {
		0% { transform: scale(1); }
		45% { transform: scale(0.97); }
		100% { transform: scale(1); }
	}
	.sw.bump { animation: tgl-bump 0.32s cubic-bezier(0.3, 1.3, 0.5, 1); }
	/* knob squash-and-stretch while sliding, scale is separate from transform so they don't fight */
	@keyframes knob-bump {
		0% { scale: 1 1; }
		40% { scale: 0.92 1.06; }
		70% { scale: 1.03 0.98; }
		100% { scale: 1 1; }
	}
	.knob.bump { animation: knob-bump 0.3s ease-out; }

	:global(:root[data-motion='reduce']) .sw, :global(:root[data-motion='reduce']) .sw.bump, :global(:root[data-motion='reduce']) .knob.bump { animation: none; }
	:global(:root[data-motion='reduce']) .knob { transition: background-color 0.001ms; }
	:global(:root[data-motion='reduce']) .sw:active:not(:disabled) .knob { width: 21px; }
	:global(:root[data-motion='reduce']) .sw.on:active:not(:disabled) .knob { transform: translateX(19px); }
</style>
