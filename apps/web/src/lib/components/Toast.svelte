<script lang="ts">
	import { untrack } from 'svelte';
	import { backOut, cubicOut } from 'svelte/easing';
	import Icon from '$lib/components/Icon.svelte';
	import { ms } from '$lib/motion';
	import { closeToast, pauseToast, resumeToast, toast, toastLeft } from '$lib/toast.svelte';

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
		const life = toast.current?.life;
		if (!life) {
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
			const to = toastLeft() / life;
			remaining = fill > 0 && el < fill ? from + (to - from) * cubicOut(el / fill) : to;
			if (remaining > 0 || toast.paused) raf = requestAnimationFrame(step);
		};
		remaining = from;
		raf = requestAnimationFrame(step);
		return () => cancelAnimationFrame(raf);
	});
</script>

<div class="layer" style:transform={toast.offset ? `translateY(${toast.offset}px)` : null}>
	{#if toast.current}
		<!-- local intros only play when their own block re-ran: wrapper on the first toast, inner box on a replacement -->
		<div class="wrap" in:drop out:dropOut>
			{#key toast.current.id}
				<div class="toast popup-surface" class:warn={toast.current.kind === 'warn'} class:error={toast.current.kind === 'error'} role={toast.current.kind === 'error' ? 'alert' : 'status'} in:drop onpointerenter={pauseToast} onpointerleave={resumeToast} onfocusin={pauseToast} onfocusout={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) resumeToast(); }}>
					<div class="msg">
						<Icon name={toast.current.kind === 'ok' ? 'check' : 'info'} size={16} />
						<span>{toast.current.text}</span>
						{#if toast.current.action}
							{@const act = toast.current.action}
							<button class="act" type="button" onclick={() => { act.run(); closeToast(); }}>{act.label}</button>
						{/if}
						<button class="x" type="button" aria-label="Dismiss" onclick={closeToast}><Icon name="x" size={14} /></button>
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
		top: calc(16px + env(safe-area-inset-top, 0px));
		left: 0;
		right: 0;
		z-index: 110;
		display: flex;
		justify-content: center;
		pointer-events: none;
		transition: transform 0.3s cubic-bezier(0.32, 0.72, 0, 1);
	}
	.wrap { display: flex; justify-content: center; }
	.toast {
		min-width: 170px;
		max-width: calc(100vw - 32px);
		overflow: hidden;
		pointer-events: auto;
	}
	.msg {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 11px 18px 12px;
		font-size: var(--fs-base);
	}
	.msg span { flex: 1; min-width: 0; }
	/* 44px hit area, the negative margin keeps the toast as short as before */
	.x { flex: none; display: grid; place-items: center; width: 44px; height: 44px; margin: -14px -18px -14px -8px; padding: 0; background: none; border: 0; border-radius: 999px; color: var(--text-3); cursor: pointer; transition: color 0.2s ease; }
	.act { flex: none; padding: 4px 8px; margin: -4px 0; background: none; border: 0; border-radius: var(--radius-sm); font: inherit; font-size: var(--fs-sm); font-weight: 600; color: var(--text); cursor: pointer; pointer-events: auto; transition: background-color 0.2s ease; }
	.act:hover { background: var(--surface-2); }
	.act:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
	.x:hover { color: var(--text); }
	.x:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
	.toast.warn .msg > :global(svg) { color: var(--warn); flex: none; }
	.toast.warn .track span { background: var(--warn); }
	.toast.error .msg > :global(svg) { color: var(--bad); flex: none; }
	.toast.error .track span { background: var(--bad); }
	.track { height: 3px; background: var(--surface-2); }
	.track span {
		display: block;
		height: 100%;
		background: var(--accent);
		transform-origin: left center;
	}
</style>
