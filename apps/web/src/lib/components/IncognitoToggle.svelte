<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	// persistent top-right toggle mounted in app/+layout.svelte, blurs grade figures until hovered
	import { flushSync } from 'svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { haptic } from '$lib/haptics';
	import { reducedMotion } from '$lib/motion';
	import { app } from '$lib/state.svelte';

	// width of the soft edge between the old and new state, keep in sync with the mask in the styles
	const SOFT = 110;
	let btn = $state<HTMLButtonElement>();
	let waving = $state(0);
	// callbacks can queue, so they apply this instead of toggling
	let target: boolean | null = null;
	// the button follows every click right away, the page only catches up when the waves settle
	let shown = $state<boolean | null>(null);
	const pressed = $derived(shown ?? app.incognito);
	function apply() {
		if (target != null) app.setIncognito(target);
		target = null;
	}

	// a view transition hit-tests its overlay instead of the page, so :hover drops mid-wave and only comes back
	// once the mouse moves; .hot carries the mouse hover through it and the first move afterwards decides
	let hot = $state(false);
	let busy = false;
	let cur: ViewTransition | null = null;
	let seq = 0;
	const enter = (e: PointerEvent) => e.pointerType === 'mouse' && (hot = true);
	const leave = () => !busy && (hot = false);
	const recheck = (e: PointerEvent) => !btn?.contains(e.target as Node) && (hot = false);
	function settle() {
		busy = false;
		if (hot) addEventListener('pointermove', recheck, { once: true });
	}

	const SLOP = 6;
	function over(e: PointerEvent): boolean {
		const r = btn?.getBoundingClientRect();
		return !!r && e.clientX >= r.left - SLOP && e.clientX <= r.right + SLOP && e.clientY >= r.top - SLOP && e.clientY <= r.bottom + SLOP;
	}
	// mid-wave down and up can hit different targets, so no click fires
	let eat = 0;
	function press(e: PointerEvent) {
		if (e.button || !over(e)) return;
		e.stopPropagation();
		eat = Infinity;
		addEventListener('pointerup', release, true);
		addEventListener('pointercancel', release, true);
		fire();
	}
	// touch can deliver its click a moment after the finger lifts
	function release() {
		eat = performance.now() + 400;
		unhold();
	}
	function unhold() {
		removeEventListener('pointerup', release, true);
		removeEventListener('pointercancel', release, true);
	}
	// detail 0 is keyboard activation
	function click(e: MouseEvent) {
		if (e.detail && performance.now() < eat) eat = 0;
		else fire();
	}

	function finish() {
		const root = document.documentElement;
		cur = null;
		shown = null;
		waving = 0;
		waves = [];
		if (raf) cancelAnimationFrame(raf);
		raf = 0;
		removeEventListener('pointerdown', press, true);
		root.classList.remove('incog-wave');
		for (const p of ['--incog-x', '--incog-y', '--incog-mask', '--incog-ring']) root.style.removeProperty(p);
	}

	const DUR = 620;
	// cubic-bezier(0.3, 0.55, 0.25, 1), the curve the single wave used in css
	function ease(t: number): number {
		const bx = (u: number) => 3 * u * (1 - u) ** 2 * 0.3 + 3 * u * u * (1 - u) * 0.25 + u ** 3;
		const by = (u: number) => 3 * u * (1 - u) ** 2 * 0.55 + 3 * u * u * (1 - u) + u ** 3;
		let lo = 0;
		let hi = 1;
		for (let i = 0; i < 24; i++) {
			const mid = (lo + hi) / 2;
			if (bx(mid) < t) lo = mid;
			else hi = mid;
		}
		return by((lo + hi) / 2);
	}

	// rings alternate between snapshot and live page, an even count ends on the snapshot
	let waves: number[] = [];
	let base = false;
	let far = 0;
	let raf = 0;
	let live = false;

	function frame() {
		const root = document.documentElement;
		const now = performance.now();
		// the snapshot takes a while on a big page, the clock waits for the overlay to show
		if (!live) waves = waves.map((t) => t + now - waves[0]!);
		const r = waves.map((t) => ease(Math.min(1, (now - t) / DUR)) * far);
		const on = (k: number) => (k % 2 ? '#000' : 'transparent');
		const stops = [on(waves.length) + ' 0px'];
		for (let k = waves.length; k >= 1; k--) {
			const rk = r[k - 1]!;
			stops.push(`${on(k)} ${Math.max(0, rk - SOFT)}px`, `${on(k - 1)} ${rk}px`);
		}
		root.style.setProperty('--incog-mask', `radial-gradient(circle at var(--incog-x) var(--incog-y), ${stops.join(', ')})`);
		const rings = waves.map((t, i) => {
			const p = Math.min(1, (now - t) / DUR);
			const a = (p < 0.45 ? 1 : 1 - (p - 0.45) / 0.55) * 7;
			const rk = r[i]!;
			return `radial-gradient(circle at var(--incog-x) var(--incog-y), transparent ${rk - 70}px, color-mix(in srgb, var(--text) ${a.toFixed(2)}%, transparent) ${rk - 30}px, transparent ${rk - 4}px)`;
		});
		root.style.setProperty('--incog-ring', rings.join(', '));
		if (now - waves.at(-1)! < DUR) {
			raf = requestAnimationFrame(frame);
			return;
		}
		raf = 0;
		// the live page only showed the first toggle, settle the real outcome under the overlay
		flushSync(settleTarget);
		cur?.skipTransition();
	}

	function settleTarget() {
		if (target != null && target !== base) app.setIncognito(target);
		target = null;
	}

	// a circle from the button reveals the new state over a snapshot of the old
	function wave() {
		if (cur && waves.length) {
			target = !target;
			shown = target;
			waves.push(performance.now());
			return;
		}
		target = !(target ?? app.incognito);
		shown = target;
		if (!('startViewTransition' in document) || !btn) {
			shown = null;
			return apply();
		}
		const want = target;
		const id = ++seq;
		busy = true;
		addEventListener('pointerdown', press, true);
		// reduced motion gets the browser's plain root crossfade
		const plain = reducedMotion();
		if (!plain) {
			const root = document.documentElement;
			const r = btn.getBoundingClientRect();
			const x = r.left + r.width / 2;
			const y = r.top + r.height / 2;
			far = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + SOFT);
			root.style.setProperty('--incog-x', `${x}px`);
			root.style.setProperty('--incog-y', `${y}px`);
			root.classList.add('incog-wave');
			waves = [performance.now()];
			live = false;
			frame();
		}
		// starting one skips the one running, whose callback still runs
		const vt = (cur = document.startViewTransition(() =>
			flushSync(() => {
				if (plain) return apply();
				app.setIncognito(want);
				base = want;
				if (id === seq) waving = id;
			})
		));
		// skipped transitions (hidden tab, a second one started) reject ready, nothing to report
		vt.ready.then(() => (live = true)).catch(() => {});
		void vt.finished
			.catch(() => {})
			.then(() => {
				if (id !== seq) return;
				if (waves.length) settleTarget();
				finish();
				settle();
			});
	}

	// same squash-and-stretch pulse as Toggle.svelte
	let bump = $state(false);
	let timer: ReturnType<typeof setTimeout> | null = null;
	function fire() {
		wave();
		haptic('select');
		if (reducedMotion()) return;
		if (timer) clearTimeout(timer);
		// drop the class for a frame so a click mid-bump restarts it instead of being lost
		bump = false;
		requestAnimationFrame(() => {
			bump = true;
			timer = setTimeout(() => (bump = false), 340);
		});
	}

	$effect(() => () => {
		seq++;
		cur?.skipTransition();
		finish();
		unhold();
		removeEventListener('pointermove', recheck);
		if (timer) clearTimeout(timer);
	});
</script>

<!-- only exists inside a wave, its own view-transition-name keeps it out of the masked root snapshot -->
{#if waving}{#key waving}<i class="ring" aria-hidden="true"></i>{/key}{/if}

<button
	bind:this={btn}
	class="trigger"
	data-keep-sheet
	data-corner="incognito"
	class:on={pressed}
	class:bump
	type="button"
	onclick={click}
	onpointerdown={() => (eat = 0)}
	onpointerenter={enter}
	onpointerleave={leave}
	class:hot
	aria-pressed={pressed}
>
	<!-- keyed so the hat drops on when turning on and lifts back when turning off, instead of snapping -->
	{#key pressed}
		<i class="iconpop" class:drop={pressed}><Icon name="incognito" size={17} /></i>
	{/key}
	<span>Incognito</span>
</button>

<style>
	.trigger {
		position: fixed;
		top: 60px;
		/* 100% shrinks when a scrollbar appears, snapping them sideways */
		right: calc(14px + 100% - 100vw);
		/* above every popup (39-41) so it works over any of them, under the tour (44+) */
		z-index: 42;
		display: inline-flex;
		align-items: center;
		height: 34px;
		padding: 0 9px;
		border-radius: 999px;
		background: var(--surface);
		border: 1px solid var(--border);
		color: var(--text-2);
		font-size: var(--fs-sm);
		font-weight: 500;
		box-shadow: var(--shadow);
		cursor: pointer;
		overflow: hidden;
		transition:
			color 0.2s ease,
			background-color 0.2s ease,
			border-color 0.2s ease,
			transform 0.55s cubic-bezier(0.34, 1.7, 0.5, 1);
	}
	.trigger:hover,
	.trigger.hot,
	.trigger:focus-visible {
		color: var(--text);
		border-color: var(--text-3);
		/* same squash-and-stretch as the feedback trigger right above it */
		transform: scale(1.05, 0.94);
	}
	.trigger.on {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-text);
	}
	.iconpop {
		display: inline-flex;
		animation: icon-lift 0.36s cubic-bezier(0.3, 1.3, 0.5, 1);
	}
	.iconpop.drop { animation-name: icon-drop; }
	@keyframes icon-drop {
		0% { transform: translateY(-7px) rotate(-10deg) scale(0.9); opacity: 0; filter: blur(2px); }
		60% { transform: translateY(1px) rotate(2deg) scale(1.08); opacity: 1; filter: blur(0); }
		100% { transform: none; }
	}
	@keyframes icon-lift {
		0% { transform: translateY(5px) scale(0.9); opacity: 0; filter: blur(2px); }
		60% { transform: translateY(-1px) scale(1.06); opacity: 1; filter: blur(0); }
		100% { transform: none; }
	}
	/* separate property from transform so it layers on the hover scale, same as Toggle's knob */
	@keyframes trigger-bump {
		0% { scale: 1 1; }
		40% { scale: 0.88 1.1; }
		70% { scale: 1.06 0.96; }
		100% { scale: 1 1; }
	}
	.trigger.bump { animation: trigger-bump 0.34s cubic-bezier(0.3, 1.3, 0.5, 1); }
	:global(:root[data-motion='reduce']) .trigger.bump, :global(:root[data-motion='reduce']) .iconpop { animation: none; }
	/* collapsed to the icon by default, same expand-on-hover language as the feedback trigger */
	.trigger span {
		max-width: 0;
		margin-left: 0;
		opacity: 0;
		white-space: nowrap;
		overflow: hidden;
		transition:
			max-width 0.6s cubic-bezier(0.34, 1.7, 0.5, 1),
			margin-left 0.6s cubic-bezier(0.34, 1.7, 0.5, 1),
			opacity 0.25s ease;
	}
	.trigger:hover span,
	.trigger.hot span,
	.trigger:focus-visible span {
		max-width: 70px;
		margin-left: 6px;
		opacity: 1;
	}
	@media (pointer: coarse) {
		.trigger { height: 44px; padding: 0 13px; }
	}
	/* phones: icon-only square at the top right, feedback sits left of it */
	@media (max-width: 760px) {
		.trigger {
			top: calc(10px + env(safe-area-inset-top, 0px));
			right: 10px;
			width: 36px;
			height: 36px;
			padding: 0;
			justify-content: center;
		}
		.trigger span { display: none; }
	}
	@keyframes -global-incog-hold {
		from, to { opacity: 1; }
	}
	:global(html.incog-wave::view-transition) { pointer-events: none; }
	/* old state sits still underneath, normal blending since the default plus-lighter would brighten the overlap */
	:global(html.incog-wave::view-transition-old(root)) { animation: none; mix-blend-mode: normal; }
	/* edge is SOFT (110px) wide, so blur eases in across a band instead of a hard wipe */
	/* the script draws the mask so waves overlap, this animation only holds it open */
	:global(html.incog-wave::view-transition-new(root)) {
		mix-blend-mode: normal;
		mask-image: var(--incog-mask);
		animation: incog-hold 20s linear both;
	}
	/* the button leaves the root snapshot so its bump and icon stay live wherever the waves are */
	:global(html.incog-wave) .trigger { view-transition-name: incog-btn; }
	:global(::view-transition-old(incog-btn)) { display: none; }
	:global(::view-transition-group(incog-btn)),
	:global(::view-transition-new(incog-btn)) { animation: none; }
	:global(::view-transition-old(incog-ring)) { display: none; }
	:global(::view-transition-group(incog-ring)),
	:global(::view-transition-new(incog-ring)) { animation: none; }
	/* faint band riding just inside the edge, low contrast so it reads as a ripple, not a flash */
	.ring {
		position: fixed;
		inset: 0;
		z-index: 43;
		pointer-events: none;
		view-transition-name: incog-ring;
		background: var(--incog-ring);
	}
</style>
