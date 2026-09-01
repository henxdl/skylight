<script lang="ts">
	import { onMount } from 'svelte';
	import '../app.css';
	import '../motion.css';
	import FeedbackPopup from '$lib/components/FeedbackPopup.svelte';
	import { reducedMotion } from '$lib/motion';
	let { children } = $props();

	// cursor-relative hover for every .card in the app: the border glow and the tiny tilt in
	// app.css's .card rule both read --card-mx/--card-my/--card-rx/--card-ry, set here as the
	// pointer moves - one listener for the whole app instead of wiring this into every card
	onMount(() => {
		if (typeof matchMedia !== 'undefined' && !matchMedia('(hover: hover)').matches) return;
		let raf = 0;
		let active: HTMLElement | null = null;
		const clear = (el: HTMLElement | null) => {
			if (!el) return;
			el.classList.remove('cardglow');
			el.style.removeProperty('--card-mx');
			el.style.removeProperty('--card-my');
			el.style.removeProperty('--card-rx');
			el.style.removeProperty('--card-ry');
		};
		function onMove(e: PointerEvent) {
			const card = (e.target as Element | null)?.closest<HTMLElement>('.card') ?? null;
			if (card !== active) {
				clear(active);
				active = card;
				card?.classList.add('cardglow');
			}
			if (!card || raf) return;
			raf = requestAnimationFrame(() => {
				raf = 0;
				if (!card.isConnected) return;
				const r = card.getBoundingClientRect();
				const x = ((e.clientX - r.left) / r.width) * 100;
				const y = ((e.clientY - r.top) / r.height) * 100;
				card.style.setProperty('--card-mx', `${x.toFixed(1)}%`);
				card.style.setProperty('--card-my', `${y.toFixed(1)}%`);
				if (!reducedMotion()) {
					card.style.setProperty('--card-rx', `${((y / 100 - 0.5) * -3).toFixed(2)}deg`);
					card.style.setProperty('--card-ry', `${((x / 100 - 0.5) * 3).toFixed(2)}deg`);
				}
			});
		}
		function onDocLeave() {
			clear(active);
			active = null;
		}
		document.addEventListener('pointermove', onMove, { passive: true });
		document.addEventListener('pointerleave', onDocLeave);
		return () => {
			document.removeEventListener('pointermove', onMove);
			document.removeEventListener('pointerleave', onDocLeave);
			clear(active);
		};
	});
</script>

{@render children()}
<FeedbackPopup />
