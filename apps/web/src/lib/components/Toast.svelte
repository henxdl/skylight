<script lang="ts">
	import { backOut } from 'svelte/easing';
	import { fade } from 'svelte/transition';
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

	// driven from script so it still counts down under the global reduced-motion rule; a repeat
	// save re-runs this with the bar partway down, so it eases back to full first instead of snapping
	let remaining = $state(1);
	$effect(() => {
		if (!toast.current) return;
		const from = remaining;
		const resetDuration = from < 0.999 ? 150 : 0;
		const start = performance.now();
		let raf = 0;
		const step = (now: number) => {
			const elapsed = now - start;
			remaining =
				elapsed < resetDuration
					? from + (1 - from) * (elapsed / resetDuration)
					: Math.max(0, 1 - (elapsed - resetDuration) / TOAST_MS);
			if (remaining > 0) raf = requestAnimationFrame(step);
		};
		raf = requestAnimationFrame(step);
		return () => cancelAnimationFrame(raf);
	});
</script>

<div class="layer">
	{#if toast.current}
		<!-- local intros only play when their own block re-ran: wrapper on the first toast, inner box on a replacement -->
		<div class="wrap" in:drop out:fade={{ duration: ms(160) }}>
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
