<script module lang="ts">
	// pushState so opening a class doesn't leave the dashboard unmounted underneath; replaceState
	// when swapping between classes so hopping around doesn't take two backs to close
	import { goto, pushState, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { appHref } from '$lib/site';
	import { app } from '$lib/state.svelte';

	export interface CourseHighlight {
		period: string;
		assignmentIds: readonly string[];
	}

	// from an activity entry: switch to the period it happened in and mark the changed rows
	export function openCourseSheet(id: string, highlight?: CourseHighlight): void {
		const href = appHref(location.hostname, `/app/courses/${id}`);
		if (highlight) app.period = highlight.period;
		const state = {
			courseId: id,
			highlightPeriod: highlight?.period,
			highlightIds: highlight ? [...highlight.assignmentIds] : undefined
		};
		if (page.state?.courseId) replaceState(href, state);
		else pushState(href, state);
	}
</script>

<script lang="ts">
	import { tick } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade } from 'svelte/transition';
	import ClassDetail from '$lib/components/ClassDetail.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { ms } from '$lib/motion';

	const courseId = $derived(page.state?.courseId ?? null);
	const highlightIds = $derived(page.state?.highlightIds ?? null);

	let panel = $state<HTMLDivElement | null>(null);
	let openedAt = $state<string | null>(null);
	// a fast double-click can land on the backdrop right after opening and flash-close the sheet
	let t0 = 0;
	// closing hands focus back to whatever opened the sheet
	let opener: HTMLElement | null = null;
	// touch-only swipe down from the grabber, the sheet follows the finger
	let dragY = $state(0);
	let dragging = $state(false);
	let dragStart = 0;

	// the body touch gesture below reuses dragY/dragging for the same close animation
	let bodyEl = $state<HTMLDivElement | null>(null);
	let bodyGestureStartY = 0;
	let bodyGestureAxis: 'close' | 'none' | null = null;
	// the bottom fade is a "more below" cue, so it has no business showing when there's nothing
	// below to scroll to - a ResizeObserver catches every reason the content's height could change
	// (switching nine-weeks period, what-if edits adding/removing rows, the window resizing) without
	// needing to hook each of those individually
	let bodyOverflowing = $state(false);
	$effect(() => {
		const el = bodyEl;
		if (!el) return;
		const check = () => (bodyOverflowing = el.scrollHeight > el.clientHeight + 1);
		check();
		const ro = new ResizeObserver(check);
		ro.observe(el);
		const mo = new MutationObserver(check);
		mo.observe(el, { childList: true, subtree: true, characterData: true });
		return () => {
			ro.disconnect();
			mo.disconnect();
		};
	});

	// slides up on open, svelte plays it backwards on close
	function slide(_node: Element, { duration = 300 }: { duration?: number } = {}) {
		return {
			duration: ms(duration),
			easing: cubicOut,
			css: (_t: number, u: number) => `transform: translateY(${u * 100}%)`
		};
	}

	function close() {
		if (typeof history !== 'undefined' && history.length > 1) history.back();
		else goto(appHref(location.hostname, '/app'));
	}

	function onDragStart(e: PointerEvent) {
		if (e.pointerType !== 'touch') return;
		dragging = true;
		dragStart = e.clientY;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
	}

	function onDragMove(e: PointerEvent) {
		if (dragging) dragY = Math.max(0, e.clientY - dragStart);
	}

	function onDragEnd() {
		if (!dragging) return;
		dragging = false;
		if (dragY > 120) {
			dragY = typeof window !== 'undefined' ? window.innerHeight : 1000;
			setTimeout(close, 200);
		} else {
			dragY = 0;
		}
	}

	// swipe-down-to-close from the body; the axis locks past a small deadzone and only closes if
	// scrolled to the top, otherwise it never preventDefaults so native scroll is untouched
	function onBodyTouchStart(e: TouchEvent) {
		const t = e.touches[0];
		if (!t) return;
		axis = null;
		y0 = t.clientY;
	}
	function onBodyTouchMove(e: TouchEvent) {
		const t = e.touches[0];
		if (!t || axis === 'none') return;
		const dy = t.clientY - y0;
		if (axis === null) {
			if (Math.abs(dy) < 10) return;
			axis = dy > 0 && (bodyEl?.scrollTop ?? 0) === 0 ? 'close' : 'none';
		}
		if (axis === 'close') {
			dragging = true;
			dragY = Math.max(0, dy);
			e.preventDefault();
		}
	}
	function onBodyTouchEnd() {
		const wasClosing = axis === 'close';
		axis = null;
		if (wasClosing) onDragEnd();
	}
	$effect(() => {
		const el = bodyEl;
		if (!el) return;
		const opts = { passive: false };
		el.addEventListener('touchstart', onBodyTouchStart, opts);
		el.addEventListener('touchmove', onBodyTouchMove, opts);
		el.addEventListener('touchend', onBodyTouchEnd);
		el.addEventListener('touchcancel', onBodyTouchEnd);
		return () => {
			el.removeEventListener('touchstart', onBodyTouchStart);
			el.removeEventListener('touchmove', onBodyTouchMove);
			el.removeEventListener('touchend', onBodyTouchEnd);
			el.removeEventListener('touchcancel', onBodyTouchEnd);
		};
	});

	function onKeydown(e: KeyboardEvent) {
		if (courseId && e.key === 'Escape') close();
	}

	$effect(() => {
		if (!courseId) return;
		const outside = (e: PointerEvent) => {
			if (performance.now() - t0 < 400) return;
			if (!panel?.contains(e.target as Node)) close();
		};
		document.addEventListener('pointerdown', outside, true);
		return () => document.removeEventListener('pointerdown', outside, true);
	});

	$effect(() => {
		if (!courseId) {
			openedAt = null;
			opener?.focus();
			opener = null;
			return;
		}
		const isNew = openedAt !== courseId;
		openedAt = courseId;
		if (isNew) t0 = performance.now();
		if (isNew && !opener) opener = document.activeElement as HTMLElement | null;
		const prevOverflow = document.documentElement.style.overflow;
		document.documentElement.style.overflow = 'hidden';
		if (isNew) tick().then(() => panel?.focus());
		return () => {
			document.documentElement.style.overflow = prevOverflow;
		};
	});
</script>

<svelte:window onkeydown={onKeydown} />

{#if courseId}
	<div class="backdrop" aria-hidden="true" transition:fade={{ duration: ms(200) }}></div>
	<div class="wrap" transition:slide={{ duration: 320 }}>
		<div
			class="sheet card"
			role="dialog"
			aria-modal="true"
			aria-label="Class detail"
			bind:this={panel}
			tabindex="-1"
			style:transform={dragY ? `translateY(${dragY}px)` : null}
			style:transition={dragging ? 'none' : `transform ${ms(200)}ms ease`}
		>
			<div
				class="chrome"
				onpointerdown={onDragStart}
				onpointermove={onDragMove}
				onpointerup={onDragEnd}
				onpointercancel={onDragEnd}
				role="presentation"
			>
				<i class="grabber" aria-hidden="true"></i>
				<button class="close" type="button" onclick={close} aria-label="Close"
					><Icon name="x" size={18} /></button
				>
			</div>
			<div class="body" class:overflowing={over} bind:this={bodyEl}>
				{#key courseId}
					<ClassDetail {courseId} {highlightIds} embedded />
				{/key}
			</div>
		</div>
	</div>
{/if}

<style>
	/* no backdrop-filter, blurring the full viewport recomposites every frame while the sheet is open */
	.backdrop {
		position: fixed;
		inset: 0;
		z-index: 40;
		background: var(--scrim);
	}

	.wrap {
		position: fixed;
		inset: 0;
		z-index: 41;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 32px;
		pointer-events: none;
	}
	.sheet {
		pointer-events: auto;
		width: min(1040px, 100%);
		max-height: min(88vh, 900px);
		display: flex;
		flex-direction: column;
		box-shadow: var(--shadow-popup);
		overflow: hidden;
	}
	.sheet:focus-visible { outline: 2px solid var(--text-3); outline-offset: -2px; }

	/* without touch-action none the browser claims the touch after a few pixels, setPointerCapture or not */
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
	}
	.close {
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
	.close:hover { color: var(--text); transform: scale(1.06); }

	.body {
		min-height: 0;
		overflow-y: auto;
		padding: 4px 28px 28px;
	}
	/* sticks to the bottom of the scrollport, only shown while there's more below */
	.body::after {
		content: '';
		display: none;
		position: sticky;
		bottom: 0;
		height: 28px;
		margin-top: -28px;
		background: linear-gradient(to bottom, transparent, var(--surface));
		pointer-events: none;
	}
	.body.overflowing::after { display: block; }

	@media (max-width: 760px) {
		.wrap { padding: 0; align-items: flex-end; }
		.sheet {
			width: 100%;
			max-height: 94vh;
			height: 94vh;
			border-radius: var(--radius) var(--radius) 0 0;
			border-bottom: 0;
		}
		/* taller on touch for a generous drag target, a scrollable body hands touches to native scroll */
		.chrome { min-height: 64px; padding: 10px 8px 4px; }
		.body { padding: 4px 16px 24px; }
		.body::after { height: 24px; margin-top: -24px; }
	}
</style>
