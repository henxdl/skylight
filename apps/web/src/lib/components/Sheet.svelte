<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	// every popup's shell, dialog on desktop, pull-down sheet on phones
	import type { Snippet } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { MediaQuery } from 'svelte/reactivity';
	import { fade, fly, type TransitionConfig } from 'svelte/transition';
	import Icon from '$lib/components/Icon.svelte';
	import { haptic } from '$lib/haptics';
	import { layer, trap } from '$lib/layers';
	import { ms } from '$lib/motion';
	import { incogWave, SheetGesture } from '$lib/sheetGesture.svelte';

	type Anim = (node: Element) => TransitionConfig;

	const rise: Anim = (node) => fly(node, { y: 16, duration: ms(260), easing: cubicOut });

	let {
		onclose,
		panel = $bindable(null),
		label,
		labelledby,
		describedby,
		desktop = false,
		outside = true,
		locked = false,
		fill = false,
		z = 40,
		backMs = 200,
		enter = rise,
		leave = rise,
		width = '440px',
		height,
		maxh = 'min(85vh, 640px)',
		phoneh,
		frame = '0',
		pad = '20px 22px',
		phonePad = '4px 20px calc(20px + env(safe-area-inset-bottom, 0px))',
		gap = '0',
		onkeydown,
		children
	}: {
		onclose: () => void;
		panel?: HTMLDivElement | null;
		label?: string;
		labelledby?: string;
		describedby?: string;
		desktop?: boolean;
		outside?: boolean;
		locked?: boolean;
		fill?: boolean;
		z?: number;
		backMs?: number;
		enter?: Anim;
		leave?: Anim;
		width?: string;
		height?: string;
		maxh?: string;
		phoneh?: string;
		frame?: string;
		pad?: string;
		phonePad?: string;
		gap?: string;
		onkeydown?: (e: KeyboardEvent) => void;
		children: Snippet;
	} = $props();

	const phone = new MediaQuery('(max-width: 760px)', false);
	const sheet = $derived(desktop || phone.current);
	const g = new SheetGesture(
		() => onclose(),
		() => locked
	);

	let bodyEl = $state<HTMLDivElement | null>(null);
	// bottom fade is a "more below" cue, needs a size check (observers below) and a scroll
	// listener, size alone left it stuck on once scrolled to the bottom
	let overflowing = $state(false);
	// "more above" cue, on only once scrolled and off again at the top, same as the settings header's
	let scrolled = $state(false);

	$effect(() => {
		const el = bodyEl;
		if (!el || !sheet) return;
		// more than the 14px rise-in nudge, or the bottom cue flashes on at load
		const SLACK = 16;
		const check = () => {
			overflowing = el.scrollHeight - el.clientHeight - el.scrollTop > SLACK;
			scrolled = el.scrollTop > 16;
		};
		let raf = 0;
		const soon = () => {
			cancelAnimationFrame(raf);
			raf = requestAnimationFrame(check);
		};
		check();
		const ro = new ResizeObserver(soon);
		ro.observe(el);
		const mo = new MutationObserver(soon);
		mo.observe(el, { childList: true, subtree: true, characterData: true });
		el.addEventListener('scroll', check, { passive: true });
		// the rise-in and highlight animations move rows without any dom or size change
		el.addEventListener('animationend', soon);
		return () => {
			cancelAnimationFrame(raf);
			ro.disconnect();
			mo.disconnect();
			el.removeEventListener('scroll', check);
			el.removeEventListener('animationend', soon);
		};
	});

	$effect(() => {
		if (bodyEl && sheet) return g.bind(bodyEl, desktop);
	});

	const opener = typeof document === 'undefined' ? null : (document.activeElement as HTMLElement | null);
	$effect(() =>
		layer(() => {
			if (!locked) onclose();
		})
	);
	$effect(() => {
		const el = panel;
		if (!el) return;
		const off = trap(el);
		if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });
		return off;
	});
	$effect(() => () => {
		g.destroy();
		const at = document.activeElement;
		if (opener?.isConnected && (!at || at === document.body)) opener.focus({ preventScroll: true });
	});

	function slide(node: Element): TransitionConfig {
		const h = phone.current ? ((node.firstElementChild as HTMLElement | null)?.offsetHeight ?? 0) : 0;
		return {
			duration: ms(320),
			easing: cubicOut,
			css: (_t, u) => `transform: translateY(${h ? `${u * h}px` : `${u * 100}%`})`
		};
	}
	const slideIn: Anim = (node) => (sheet ? slide(node) : enter(node));
	const slideOut: Anim = (node) => (sheet ? slide(node) : leave(node));

	function press() {
		if (outside && !incogWave()) onclose();
	}

	export function reset(): void {
		g.reset();
	}
</script>

<div
	class="popup-backdrop"
	data-sheet
	aria-hidden="true"
	style:z-index={z - 1}
	onclick={press}
	transition:fade={{ duration: ms(sheet ? Math.max(backMs, 200) : backMs) }}
></div>
<div class="wrap" role="presentation" style:z-index={z} in:slideIn out:slideOut onintrostart={reset}>
	<div
		class={['pan', desktop ? 'card big' : 'popup-surface', { sheet, fill, dragging: g.dragging }]}
		data-sheet
		role="dialog"
		aria-modal="true"
		aria-label={label}
		aria-labelledby={labelledby}
		aria-describedby={describedby}
		tabindex="-1"
		bind:this={panel}
		{onkeydown}
		style:--w={width}
		style:--h={height ?? 'auto'}
		style:--mh={height ?? maxh}
		style:--frame={frame}
		style:--pad={pad}
		style:--pp={phonePad}
		style:--ph={phoneh ?? 'min(85dvh, calc(100dvh - 146px))'}
		style:--gap={gap}
		style:transform={sheet && g.dragY ? `translateY(${g.dragY}px)` : null}
		style:transition={sheet ? g.transition : null}
	>
		{#if sheet}
			<div class="chrome" onpointerdown={g.grab} role="presentation">
				<i class="grabber" aria-hidden="true" title="Drag down to close"></i>
				<button
					class="x"
					type="button"
					disabled={locked}
					onclick={() => {
						haptic('close');
						onclose();
					}}
					aria-label="Close"><Icon name="x" size={18} /></button
				>
			</div>
		{/if}
		<div class="bodywrap">
			{#if sheet}<i class="fade top" class:on={scrolled} aria-hidden="true"></i>{/if}
			<div class="body" bind:this={bodyEl}>{@render children()}</div>
			{#if sheet}<i class="fade bottom" class:on={overflowing} aria-hidden="true"></i>{/if}
		</div>
	</div>
</div>

<style>
	.wrap { position: fixed; inset: 0; display: grid; place-items: center; padding: 24px; pointer-events: none; }
	/* every var is set on each panel, a popup nested in another would inherit its size otherwise */
	.pan {
		pointer-events: auto;
		width: min(var(--w), 100%);
		height: var(--h, auto);
		max-height: var(--mh);
		display: flex;
		flex-direction: column;
		padding: var(--frame);
		overflow: hidden;
	}
	.pan.big { box-shadow: 0 30px 80px rgb(0 0 0 / 0.35); }
	.pan:focus-visible { outline: 2px solid var(--text-3); outline-offset: 3px; }
	.pan.sheet:focus-visible { outline-offset: -2px; }
	/* safari still wants the prefix, without it a mouse pull can select the text it passes over */
	.pan.dragging { user-select: none; -webkit-user-select: none; }

	/* without touch-action:none the browser's pan claims the touch after a few px, despite setPointerCapture */
	.chrome {
		display: flex;
		align-items: center;
		justify-content: center;
		position: relative;
		flex: none;
		min-height: 48px;
		padding: 8px 8px 0;
		touch-action: none;
	}
	.grabber {
		width: 36px;
		height: 4px;
		border-radius: 999px;
		background: var(--border);
		transition:
			width 0.2s cubic-bezier(0.3, 0.7, 0.3, 1),
			background-color 0.2s ease;
	}
	/* a mouse can pull the bar down too, so the handle says it's grabbable */
	@media (hover: hover) {
		.chrome { cursor: grab; user-select: none; -webkit-user-select: none; }
		.chrome:hover .grabber { width: 52px; background: var(--text-3); }
		.pan.dragging .chrome { cursor: grabbing; }
		.pan.dragging .grabber { width: 64px; background: var(--text-2); }
	}
	.x {
		position: absolute;
		top: 8px;
		right: 8px;
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: 999px;
		color: var(--text-2);
		cursor: pointer;
		transition:
			color 0.2s ease,
			transform 0.2s ease;
	}
	.x:hover { color: var(--text); transform: scale(1.06); }
	/* pulled over the frame so the strip above the bar grabs too */
	.big .chrome { margin: -20px -22px 0; padding-top: 28px; }
	.big .x { top: 28px; right: 30px; }

	/* outside the scroller, a sticky ::after in .body got pushed up by its bottom padding */
	.bodywrap { position: relative; display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; }
	.body {
		flex: 1 1 auto;
		min-height: 0;
		overflow-y: auto;
		/* a sheet never scrolls sideways, anything too wide wraps or gets clipped instead */
		overflow-x: hidden;
		padding: var(--pad);
		display: flex;
		flex-direction: column;
		gap: var(--gap);
	}
	.big .body { display: block; }
	/* no native bounce or chain, the sheet's own pull-down is the overscroll */
	.sheet .body { overscroll-behavior: contain; }
	.fade {
		position: absolute;
		left: 0;
		right: 0;
		height: 40px;
		opacity: 0;
		transition: opacity 0.2s ease;
		pointer-events: none;
	}
	.fade.bottom {
		bottom: 0;
		background: linear-gradient(to bottom, color-mix(in srgb, var(--surface) 0%, transparent), var(--surface));
	}
	/* same cue flipped, fades content under the grabber */
	.fade.top {
		top: 0;
		background: linear-gradient(to top, color-mix(in srgb, var(--surface) 0%, transparent), var(--surface));
	}
	.fade.on { opacity: 1; }

	@media (max-width: 760px) {
		.wrap { padding: 0; place-items: end center; }
		.pan {
			width: 100%;
			height: auto;
			/* shared phone height, the floating incognito button sits at 104-138px so stay below it */
			max-height: min(85dvh, calc(100dvh - 146px));
			border-radius: var(--radius) var(--radius) 0 0;
			border-bottom: 0;
		}
		.pan.fill {
			height: var(--ph, min(85dvh, calc(100dvh - 146px)));
			max-height: var(--ph, min(85dvh, calc(100dvh - 146px)));
		}
		/* taller on touch for a generous pull target, the body can't take it since native scroll owns the touch */
		.chrome { min-height: 64px; padding: 10px 8px 4px; }
		.body { padding: var(--pp); }
		.fade { height: 32px; }
	}
</style>
