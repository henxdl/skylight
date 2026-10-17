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
	import { haptic } from '$lib/haptics';
	import { ms } from '$lib/motion';

	const courseId = $derived(page.state?.courseId ?? null);
	const highlightIds = $derived(page.state?.highlightIds ?? null);
	const highlightPeriod = $derived(page.state?.highlightPeriod ?? null);

	let panel = $state<HTMLDivElement | null>(null);
	let openedAt = $state<string | null>(null);
	// a fast double-click can land on the backdrop right after opening and flash-close the sheet
	let openedTime = 0;
	// pull the top bar down with a finger or the mouse, the sheet follows the pointer
	let dragY = $state(0);
	let dragging = $state(false);
	let dragStart = 0;
	// release velocity in px/ms, smoothed over the last few moves so a flick counts but a jitter doesn't
	let dragVel = 0;
	let dragLastY = 0;
	let dragLastAt = 0;
	// how the sheet travels once let go: back to rest with a small overshoot, or off the bottom
	let settle = $state<'rest' | 'bounce' | 'away'>('rest');
	let settleMs = $state(200);
	let pastClose = false;
	const DRAG_CLOSE = 140; // px pulled before letting go closes it
	let closeTimer: ReturnType<typeof setTimeout> | undefined;

	// the body gesture below shares dragY/dragging and the close animation
	let bodyEl = $state<HTMLDivElement | null>(null);
	// the pull is measured from where the finger was when the body hit its top
	let pullX = 0;
	let pullY: number | null = null;
	let pulling = false;
	// bottom fade is a "more below" cue, needs a size check (observers below) and a scroll
	// listener, size alone left it stuck on once scrolled to the bottom
	let bodyOverflowing = $state(false);
	// "more above" cue, on only once scrolled and off again at the top, same as the settings header's
	let scrolledPastTop = $state(false);
	$effect(() => {
		const el = bodyEl;
		if (!el) return;
		// more than the 14px rise-in nudge, or the bottom cue flashes on at load
		const SLACK = 16;
		const check = () => {
			bodyOverflowing = el.scrollHeight - el.clientHeight - el.scrollTop > SLACK;
			scrolledPastTop = el.scrollTop > 16;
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

	// the pointer that grabbed the bar, a second finger or stray mouse can't hijack the drag
	let dragId: number | null = null;
	// a pause this long before letting go means it was set down, not flicked
	const FLICK_STALE = 80;

	function onDragStart(e: PointerEvent) {
		if (e.pointerType === 'mouse' && e.button !== 0) return;
		if (dragId !== null || (e.target as Element).closest('.close')) return;
		// a mouse press would start a text selection or native drag in the body below and fight the pull
		if (e.pointerType === 'mouse') e.preventDefault();
		clearTimeout(closeTimer);
		settle = 'rest';
		dragging = true;
		dragId = e.pointerId;
		dragStart = e.clientY - dragY;
		dragVel = 0;
		pastClose = false;
		dragLastY = e.clientY;
		dragLastAt = e.timeStamp;
		try {
			(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		} catch {
			/* pointer already gone; the window listeners below still end the drag */
		}
		// on window, not the handle: if capture is refused or lost the release would never reach the
		// bar and the sheet would stay stuck to the cursor
		addEventListener('pointermove', onDragMove);
		addEventListener('pointerup', onDragEnd);
		addEventListener('pointercancel', onDragEnd);
	}

	function stopDragListeners() {
		dragId = null;
		removeEventListener('pointermove', onDragMove);
		removeEventListener('pointerup', onDragEnd);
		removeEventListener('pointercancel', onDragEnd);
	}

	function onDragMove(e: PointerEvent) {
		if (!dragging || e.pointerId !== dragId) return;
		// button let go somewhere we never heard about (outside the window, devtools)
		if (e.pointerType === 'mouse' && e.buttons === 0) return onDragEnd(e);
		const dt = e.timeStamp - dragLastAt;
		// mice can fire moves well under a frame apart, a floor keeps one tiny gap from reading as a flick
		if (dt > 0) dragVel = dragVel * 0.6 + ((e.clientY - dragLastY) / Math.max(dt, 8)) * 0.4;
		dragLastY = e.clientY;
		dragLastAt = e.timeStamp;
		// resists a little past the close point so it feels like it's about to let go
		const raw = Math.max(0, e.clientY - dragStart);
		// a detent each way across the close point, so you feel where letting go will shut it
		if (raw > DRAG_CLOSE !== pastClose) {
			pastClose = raw > DRAG_CLOSE;
			haptic('tick');
		}
		dragY = raw > DRAG_CLOSE ? DRAG_CLOSE + (raw - DRAG_CLOSE) * 0.6 : raw;
	}

	function onDragEnd(e?: PointerEvent) {
		if (e && e.pointerId !== dragId) return;
		if (e) stopDragListeners();
		if (!dragging) return;
		dragging = false;
		if (e && e.timeStamp - dragLastAt > FLICK_STALE) dragVel = 0;
		const off = typeof window !== 'undefined' ? window.innerHeight : 1000;
		// far enough, or a quick downward flick
		if (dragY > DRAG_CLOSE || (dragY > 24 && dragVel > 0.9)) {
			// carries the release speed down, never slower than a gentle slide
			settleMs = Math.round(Math.min(420, Math.max(180, (off - dragY) / Math.max(dragVel, 1.4))));
			settle = 'away';
			haptic('close');
			dragY = off;
			closeTimer = setTimeout(close, settleMs);
		} else {
			settle = 'bounce';
			// lands with the overshoot, not when let go
			setTimeout(() => haptic('tap'), 140);
			settleMs = 520;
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
	const WHEEL_CLOSE = 440; // summed upward delta, about four mouse-wheel notches, desktop wants a deliberate scroll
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
			haptic('close');
			setTimeout(close, 200);
			return;
		}
		wheelTracking = true;
		dragY = wheelAcc * 0.28;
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

	// a drag still held when the sheet unmounts would leave the window listeners behind
	$effect(() => stopDragListeners);

	function onKeydown(e: KeyboardEvent) {
		if (courseId && e.key === 'Escape') close();
	}

	$effect(() => {
		if (!courseId) return;
		const outside = (e: PointerEvent) => {
			if (performance.now() - openedTime < 400) return;
			// incognito button floats above the sheet so it works without leaving it
			// select menus are portaled to body, so picking a period there reads as a click outside the panel
			if ((e.target as Element | null)?.closest?.('[data-keep-sheet], [role="listbox"]')) return;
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
			haptic('tap');
			openedTime = performance.now();
			// a pulled-closed sheet leaves pull state parked offscreen, start clean
			clearTimeout(wheelTimer);
			stopDragListeners();
			dragY = 0;
			dragging = false;
			clearTimeout(closeTimer);
			settle = 'rest';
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
			style:transition={dragging || wheelTracking
				? 'none'
				: settle === 'bounce'
					? `transform ${ms(settleMs)}ms cubic-bezier(0.34, 1.7, 0.5, 1)`
					: settle === 'away'
						? `transform ${ms(settleMs)}ms cubic-bezier(0.3, 0.6, 0.6, 1)`
						: `transform ${ms(200)}ms ease`}
			class:dragging
		>
			<div
				class="chrome"
				onpointerdown={onDragStart}
				role="presentation"
			>
				<i class="grabber" aria-hidden="true" title="Drag down to close"></i>
				<button class="close" type="button" onclick={() => {
						haptic('close');
						close();
					}} aria-label="Close"
					><Icon name="x" size={18} /></button
				>
			</div>
			<div class="bodywrap">
				<i class="fade top" class:on={scrolledPastTop} aria-hidden="true"></i>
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
		padding: 24px;
		pointer-events: none;
	}
	.sheet {
		/* the side gap is the card's own padding plus the scroller's --pad; the bottom one lives inside the scroller so content runs to the card edge mid-scroll instead of stopping above an empty band */
		--edge: 22px;
		--pad: 28px;
		padding: 20px var(--edge) 0;
		pointer-events: auto;
		width: min(1040px, 100%);
		/* every popup shares this fixed height so they all take the same space, content scrolls inside */
		height: min(85vh, 760px);
		display: flex;
		flex-direction: column;
		box-shadow: 0 30px 80px rgb(0 0 0 / 0.35);
		overflow: hidden;
	}
	.sheet:focus-visible {
		outline: 2px solid var(--text-3);
		outline-offset: -2px;
	}
	/* safari still wants the prefix, without it a mouse pull can select the text it passes over */
	.sheet.dragging {
		user-select: none;
		-webkit-user-select: none;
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
		transition:
			width 0.2s cubic-bezier(0.3, 0.7, 0.3, 1),
			background-color 0.2s ease;
	}
	/* a mouse can pull the bar down too, so the handle says it's grabbable */
	@media (hover: hover) {
		.chrome {
			cursor: grab;
			user-select: none;
			-webkit-user-select: none;
		}
		.chrome:hover .grabber {
			width: 52px;
			background: var(--text-3);
		}
		.sheet.dragging .chrome {
			cursor: grabbing;
		}
		.sheet.dragging .grabber {
			width: 64px;
			background: var(--text-2);
		}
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
		/* bottom gap matches the sides (card padding + --pad) once scrolled to the end */
		padding: 4px var(--pad) calc(var(--edge) + var(--pad));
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
			--pad: 16px;
			width: 100%;
			/* shared phone height, the floating incognito button sits at 104-138px so stay below it */
			height: min(85dvh, calc(100dvh - 146px));
			border-radius: var(--radius) var(--radius) 0 0;
			border-bottom: 0;
		}
		/* taller on touch for a generous pull target, the body can't take it since native scroll owns the touch */
		.chrome {
			min-height: 64px;
			padding: 10px 8px 4px;
		}
		.body {
			/* home indicator area comes on top of the even gap */
			padding: 4px var(--pad) calc(var(--edge) + var(--pad) + env(safe-area-inset-bottom, 0px));
		}
		.fade {
			height: 32px;
		}
	}
</style>
