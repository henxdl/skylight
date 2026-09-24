<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script module lang="ts">
	// pushState so opening a class doesn't leave the dashboard unmounted underneath; replaceState
	// when swapping between classes so hopping around doesn't take two backs to close
	import { pushState, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { gotoApp } from '$lib/navigate';
	import { appHref } from '$lib/site';

	export interface CourseHighlight {
		period: string;
		assignmentIds: readonly string[];
	}

	// from an activity entry: open on that period and highlight the changed rows, plain opens always land on the latest
	export function openCourseSheet(id: string, highlight?: CourseHighlight): void {
		const href = appHref(location.hostname, `/app/courses/${id}`);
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
	const highlightPeriod = $derived(page.state?.highlightPeriod ?? null);

	let panel = $state<HTMLDivElement | null>(null);
	let openedAt = $state<string | null>(null);
	// a fast double-click can land on the backdrop right after opening and flash-close the sheet
	let openedTime = 0;
	// touch-only swipe down from the grabber, the sheet follows the finger
	let dragY = $state(0);
	let dragging = $state(false);
	let dragStart = 0;

	// the body gesture below shares dragY/dragging and the close animation
	let bodyEl = $state<HTMLDivElement | null>(null);
	// the pull is measured from where the finger was when the body hit its top
	let pullX = 0;
	let pullY: number | null = null;
	let pulling = false;
	// bottom fade is a "more below" cue, needs a size check (observers below) and a scroll
	// listener, size alone left it stuck on once scrolled to the bottom
	let bodyOverflowing = $state(false);
	// "more above" cue, 0 at the top and eases in with the scroll distance, so it only exists once scrolled
	let topFade = $state(0);
	$effect(() => {
		const el = bodyEl;
		if (!el) return;
		// more than the 14px rise-in nudge, or the bottom cue flashes on at load
		const SLACK = 16;
		const check = () => {
			bodyOverflowing = el.scrollHeight - el.clientHeight - el.scrollTop > SLACK;
			topFade = Math.min(1, Math.max(0, el.scrollTop / 40));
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

	// slides up on open and back down on close, same on desktop and mobile
	function slide(_node: Element, { duration = 300 }: { duration?: number } = {}) {
		return {
			duration: ms(duration),
			easing: cubicOut,
			css: (_t: number, u: number) => `transform: translateY(${u * 100}%)`
		};
	}

	function close() {
		if (typeof history !== 'undefined' && history.length > 1) history.back();
		else void gotoApp(location.hostname, '/app');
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

	// pull down to close from the body, native scroll owns the touch while scrollTop > 0
	function onBodyTouchStart(e: TouchEvent) {
		const t = e.touches[0];
		if (!t) return;
		pulling = false;
		pullX = t.clientX;
		pullY = (bodyEl?.scrollTop ?? 0) <= 0 ? t.clientY : null;
	}
	function onBodyTouchMove(e: TouchEvent) {
		const t = e.touches[0];
		if (!t) return;
		if ((bodyEl?.scrollTop ?? 0) > 0) {
			pullY = null;
			return;
		}
		if (pullY === null) {
			pullX = t.clientX;
			pullY = t.clientY;
		}
		const dy = t.clientY - pullY;
		// a mostly sideways drag (chart scrubbing) isn't a pull
		if (!pulling && (dy < 6 || dy < Math.abs(t.clientX - pullX))) return;
		if (dy <= 0) {
			// finger back above where the pull began, hand it to scrolling
			pulling = false;
			pullY = t.clientY;
			dragging = false;
			dragY = 0;
			return;
		}
		pulling = true;
		dragging = true;
		dragY = dy;
		if (e.cancelable) e.preventDefault();
	}
	function onBodyTouchEnd() {
		const was = pulling;
		pulling = false;
		pullY = null;
		if (was) onDragEnd();
	}

	// wheel/trackpad: only a gesture that started with the body at its top can pull, so momentum
	// tails after scrolling up don't close it. follows 1:1, closes at enough delta, eases back otherwise
	const WHEEL_CLOSE = 200; // summed upward delta, about two mouse-wheel notches
	const WHEEL_GAP = 250; // ms of silence that ends a gesture
	let wheelAcc = 0;
	let wheelLastAt = 0;
	let wheelArmed = false; // this gesture began at the top, so its upward ticks count
	let wheelMovedAt = 0; // last tick that still scrolled the content
	let wheelPrevAbs = 0;
	let wheelClosing = false;
	let wheelTimer: ReturnType<typeof setTimeout> | undefined;
	// tells the panel transform to track the wheel 1:1, reusing dragging would trip our own guard
	let wheelTracking = $state(false);
	function wheelRelease() {
		clearTimeout(wheelTimer);
		wheelAcc = 0;
		wheelTracking = false;
		if (!wheelClosing) dragY = 0;
	}
	function onBodyWheel(e: WheelEvent) {
		const el = bodyEl;
		if (!el || dragging || wheelClosing || e.ctrlKey) return;
		const now = performance.now();
		const gap = now - wheelLastAt;
		if (gap > WHEEL_GAP) {
			// a new gesture, decide once whether it may pull
			wheelAcc = 0;
			wheelArmed = el.scrollTop <= 0;
		}
		wheelLastAt = now;
		// line-mode wheels (firefox) report 3 per notch instead of ~100 pixels
		const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
		const prev = wheelPrevAbs;
		wheelPrevAbs = Math.abs(dy);
		if (dy > 0 || el.scrollTop > 0) {
			wheelMovedAt = now;
			// scrolling down or room above, this gesture can't close it even if it reaches the top later
			wheelArmed = false;
			if (wheelAcc) wheelRelease();
			return;
		}
		// wheel notches arrive under WHEEL_GAP apart, so re-arm on a short beat or a growing push
		// (a trackpad's momentum tail decays instead)
		if (!wheelArmed && dy < 0 && now - wheelMovedAt > 60 && (gap > 80 || -dy > prev + 2)) {
			wheelArmed = true;
			wheelAcc = 0;
		}
		if (!wheelArmed || dy === 0) return;
		wheelAcc -= dy;
		if (wheelAcc >= WHEEL_CLOSE) {
			wheelClosing = true;
			wheelTracking = false;
			clearTimeout(wheelTimer);
			dragY = typeof window !== 'undefined' ? window.innerHeight : 1000;
			setTimeout(close, 200);
			return;
		}
		wheelTracking = true;
		dragY = wheelAcc * 0.35;
		clearTimeout(wheelTimer);
		wheelTimer = setTimeout(wheelRelease, WHEEL_GAP);
	}
	$effect(() => {
		const el = bodyEl;
		if (!el) return;
		const opts = { passive: false };
		el.addEventListener('touchstart', onBodyTouchStart, { passive: true });
		el.addEventListener('touchmove', onBodyTouchMove, opts);
		el.addEventListener('touchend', onBodyTouchEnd);
		el.addEventListener('touchcancel', onBodyTouchEnd);
		el.addEventListener('wheel', onBodyWheel, { passive: true });
		return () => {
			clearTimeout(wheelTimer);
			el.removeEventListener('touchstart', onBodyTouchStart);
			el.removeEventListener('touchmove', onBodyTouchMove);
			el.removeEventListener('touchend', onBodyTouchEnd);
			el.removeEventListener('touchcancel', onBodyTouchEnd);
			el.removeEventListener('wheel', onBodyWheel);
		};
	});

	function onKeydown(e: KeyboardEvent) {
		if (courseId && e.key === 'Escape') close();
	}

	$effect(() => {
		if (!courseId) return;
		const outside = (e: PointerEvent) => {
			if (performance.now() - openedTime < 400) return;
			// incognito button floats above the sheet so it works without leaving it
			if ((e.target as Element | null)?.closest?.('[data-keep-sheet]')) return;
			if (!panel?.contains(e.target as Node)) close();
		};
		document.addEventListener('pointerdown', outside, true);
		return () => document.removeEventListener('pointerdown', outside, true);
	});

	$effect(() => {
		if (!courseId) {
			openedAt = null;
			return;
		}
		const isNew = openedAt !== courseId;
		openedAt = courseId;
		if (isNew) {
			openedTime = performance.now();
			// a pulled-closed sheet leaves pull state parked offscreen, start clean
			clearTimeout(wheelTimer);
			dragY = 0;
			dragging = false;
			wheelAcc = 0;
			wheelArmed = false;
			wheelLastAt = 0;
			wheelClosing = false;
			wheelTracking = false;
		}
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
			style:transition={dragging || wheelTracking ? 'none' : 'transform 200ms ease'}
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
			<div class="bodywrap">
				<i class="fade top" style:opacity={topFade} aria-hidden="true"></i>
				<div class="body" bind:this={bodyEl}>
					{#key courseId}
						<ClassDetail {courseId} {highlightIds} {highlightPeriod} embedded />
					{/key}
				</div>
				<i class="fade bottom" class:on={bodyOverflowing} aria-hidden="true"></i>
			</div>
		</div>
	</div>
{/if}

<style>
	/* no backdrop-filter, blurring the viewport behind an opacity fade recomposites every frame */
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
		box-shadow: 0 30px 80px rgb(0 0 0 / 0.35);
		overflow: hidden;
	}
	.sheet:focus-visible {
		outline: 2px solid var(--text-3);
		outline-offset: -2px;
	}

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
	.close:hover {
		color: var(--text);
		transform: scale(1.06);
	}

	.body {
		flex: 1 1 auto;
		min-height: 0;
		overflow-y: auto;
		/* no native bounce or chain, the sheet's own pull-down is the overscroll */
		overscroll-behavior: contain;
		padding: 4px 28px 28px;
	}
	/* outside the scroller, a sticky ::after in .body got pushed up by its bottom padding */
	.bodywrap {
		position: relative;
		display: flex;
		flex-direction: column;
		flex: 1 1 auto;
		min-height: 0;
	}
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
		transition: none;
		background: linear-gradient(to top, color-mix(in srgb, var(--surface) 0%, transparent), var(--surface));
	}
	.fade.on {
		opacity: 1;
	}

	@media (max-width: 760px) {
		.wrap {
			padding: 0;
			align-items: flex-end;
		}
		.sheet {
			width: 100%;
			max-height: 94vh;
			height: 94vh;
			border-radius: var(--radius) var(--radius) 0 0;
			border-bottom: 0;
		}
		/* taller on touch for a generous pull target, the body can't take it since native scroll owns the touch */
		.chrome {
			min-height: 64px;
			padding: 10px 8px 4px;
		}
		.body {
			padding: 4px 16px 24px;
		}
		.fade {
			height: 32px;
		}
	}
</style>
