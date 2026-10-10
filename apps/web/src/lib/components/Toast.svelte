<script lang="ts">
	import { untrack } from 'svelte';
	import { backOut, cubicOut } from 'svelte/easing';
	import Icon from '$lib/components/Icon.svelte';
	import { ms } from '$lib/motion';
	import { TOAST_MS, toast } from '$lib/toast.svelte';

	function drop(_node: Element) {
		return {
			duration: ms(420),
			easing: backOut,
			css: (t: number, u: number) =>
				`opacity: ${Math.min(1, t)}; transform: translateY(${u * -56}px)`
		};
	}

	// the intro played backwards: an outro's progress runs 0 to 1 while t falls, so flipping the easing mirrors backOut exactly
	function dropOut(_node: Element) {
		return {
			duration: ms(420),
			easing: (p: number) => 1 - backOut(1 - p),
			css: (t: number) => `opacity: ${Math.min(1, t)}; transform: translateY(${(1 - t) * -56}px)`
		};
	}

	// driven from script so it still counts down under the global reduced-motion rule
	let remaining = $state(1);
	let live = false; // a toast is already up, so a new one is a refresh
	$effect(() => {
		if (!toast.current) {
			live = false;
			return;
		}
		// a refreshed toast refills from where the bar was instead of snapping to full, then counts down the rest
		const from = live ? untrack(() => remaining) : 1;
		live = true;
		const fill = from < 0.98 ? ms(320) : 0;
		const start = performance.now();
		let raf = 0;
		const step = (now: number) => {
			// the frame timestamp can predate performance.now() above, a negative elapsed with no fill divided by zero and froze the bar
			const el = Math.max(0, now - start);
			remaining =
				fill > 0 && el < fill
					? from + (1 - from) * cubicOut(el / fill)
					: Math.max(0, 1 - (el - fill) / (TOAST_MS - fill));
			if (remaining > 0) raf = requestAnimationFrame(step);
		};
		remaining = from;
		raf = requestAnimationFrame(step);
		return () => cancelAnimationFrame(raf);
	});
</script>

<div class="layer">
	{#if toast.current}
		<!-- local intros only play when their own block re-ran: wrapper on the first toast, inner box on a replacement -->
		<div class="wrap" in:drop out:dropOut>
			{#key toast.current.id}
				<div class="toast popup-surface" class:warn={toast.current.kind === 'warn'} role={toast.current.kind === 'warn' ? 'alert' : 'status'} aria-live="polite" in:drop>
					<div class="msg">
						<Icon name={toast.current.kind === 'warn' ? 'info' : 'check'} size={16} />
						<span>{toast.current.text}</span>
					</div>
					<div class="track" aria-hidden="true">
						<span style:transform="scaleX({remaining})"></span>
					</div>
				</div>
			{/key}
		</div>
	{/if}
</div>

<style>
	.layer {
		position: fixed;
		top: 16px;
		left: 0;
		right: 0;
		z-index: 60;
		display: flex;
		justify-content: center;
		pointer-events: none;
	}
	.wrap { display: flex; justify-content: center; }
	.toast {
		min-width: 170px;
		max-width: calc(100vw - 32px);
		overflow: hidden;
	}
	.msg {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 11px 18px 12px;
		font-size: 0.92rem;
	}
	.toast.warn .msg :global(svg) { color: var(--warn); flex: none; }
	.toast.warn .track span { background: var(--warn); }
	.track { height: 3px; background: var(--surface-2); }
	.track span {
		display: block;
		height: 100%;
		background: var(--accent);
		transform-origin: left center;
	}
</style>
