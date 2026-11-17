<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { loadMotion } from '$lib/marketing/anim';

	let {
		x = '0%',
		y = '0%',
		w = '60%',
		ratio = 1,
		skew = -10,
		strength = 0.16,
		soft = 12,
		scroll = false
	}: {
		x?: string;
		y?: string;
		w?: string;
		ratio?: number;
		skew?: number;
		strength?: number;
		soft?: number;
		scroll?: boolean;
	} = $props();

	type Pt = readonly [number, number];

	// Logo.svelte's window rescaled to 0..100, bars where the logo has them
	const TL: Pt = [27.3, 0];
	const TR: Pt = [96.6, 14];
	const BR: Pt = [100, 100];
	const BL: Pt = [0, 82.6];
	const U = 0.48;
	const V = 0.44;
	const G = 0.018;

	const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
	const at = (u: number, v: number): Pt => lerp(lerp(TL, TR, u), lerp(BL, BR, u), v);
	const quad = (u0: number, u1: number, v0: number, v1: number): Pt[] => [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
	const pts = (q: Pt[]): string => q.map(([a, b]) => `${a.toFixed(2)},${b.toFixed(2)}`).join(' ');

	const PANES = [
		{ pts: pts(quad(0, U - G, 0, V - G)), hi: false },
		{ pts: pts(quad(U + G, 1, 0, V - G)), hi: true },
		{ pts: pts(quad(0, U - G, V + G, 1)), hi: false },
		{ pts: pts(quad(U + G, 1, V + G, 1)), hi: false }
	];
	const BARS = [quad(U - G, U + G, 0, 1), quad(0, 1, V - G, V + G)].map((q) => `M${pts(q).replaceAll(' ', 'L')}Z`).join('');

	let el: HTMLElement;

	$effect(() => {
		if (!scroll) return;
		let dead = false;
		let undo = () => {};

		void loadMotion().then((m) => {
			if (dead || !m) return;
			const ctx = m.gsap.context(() => {
				m.gsap.to(el, {
					xPercent: -9,
					yPercent: 7,
					skewX: -5,
					ease: 'none',
					scrollTrigger: { trigger: el.closest('section') ?? el, start: 'top top', end: 'bottom top', scrub: 0.8 }
				});
			}, el);
			undo = () => ctx.revert();
		});

		return () => {
			dead = true;
			undo();
		};
	});
</script>

<div
	class="sky"
	bind:this={el}
	aria-hidden="true"
	style:--x={x}
	style:--y={y}
	style:--w={w}
	style:--ratio={ratio}
	style:--skew="{skew}deg"
	style:--s={strength}
	style:--soft="{soft}px"
>
	<svg viewBox="0 0 100 100" preserveAspectRatio="none">
		<path class="bar" d={BARS} />
		{#each PANES as p, i (i)}<polygon class="pane" class:hi={p.hi} points={p.pts} />{/each}
	</svg>
</div>

<style>
	/* light-on-light vanishes, so light themes get a warm lift and darker mullions */
	.sky {
		--warm: color-mix(in srgb, var(--surface) 97%, var(--warn));
		--pane: var(--m-sky, light-dark(color-mix(in srgb, var(--warm) calc(min(1, var(--s) * 3.4) * 100%), transparent), color-mix(in srgb, var(--text) calc(var(--s) * 55%), transparent)));
		--bar: var(--m-sky-bar, light-dark(color-mix(in srgb, var(--text) calc(var(--s) * 24%), transparent), transparent));
		position: absolute;
		left: var(--x);
		top: var(--y);
		width: var(--w);
		aspect-ratio: var(--ratio);
		z-index: 0;
		pointer-events: none;
		mask-image: linear-gradient(100deg, transparent 4%, #000 46%), radial-gradient(closest-side, #000 62%, transparent);
		mask-composite: intersect;
	}
	/* inset so the shear and the blur stay inside the mask's box */
	svg {
		position: absolute;
		inset: 12%;
		width: 76%;
		height: 76%;
		overflow: visible;
		transform: skewX(var(--skew));
		filter: blur(var(--soft));
		will-change: translate, rotate, scale, opacity;
		animation:
			settle 2.6s 0.2s cubic-bezier(0.16, 1, 0.3, 1) both,
			drift 28s 2.8s ease-in-out infinite alternate;
	}
	.pane { fill: var(--pane); opacity: 0.78; }
	.pane.hi { opacity: 1; }
	.bar { fill: var(--bar); }
	@keyframes settle {
		from {
			opacity: 0;
			scale: 1.05;
			translate: 5% -4%;
		}
	}
	@keyframes drift {
		from { translate: 0 0; rotate: 0deg; }
		to { translate: -2.5% 1.5%; rotate: -1deg; }
	}
</style>
