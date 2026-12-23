<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { loadMotion } from '$lib/marketing/anim';
	import { CALC, MOVES, signed } from '$lib/marketing/sample';
	import WhatIfDemo from '$lib/marketing/WhatIfDemo.svelte';

	// one beat: a grade posts and the average moves
	// markup is the finished picture, so no js and reduced motion just see the end state
	const EXAM = MOVES.exam;

	const LINE = 'M10 120 L54 112 L98 122 L142 98 L186 90 L230 94 L274 66 L318 54';
	const PTS = [
		[10, 120],
		[54, 112],
		[98, 122],
		[142, 98],
		[186, 90],
		[230, 94],
		[274, 66],
		[318, 54]
	];
	const endY = (pct: number | null): number => Math.min(142, Math.max(24, 34 + (CALC.now - (pct ?? 0)) * 6));

	const DRAW = 1.1;
	const DRAW_AT = 0.35;
	const DRAW_EASE = 'power1.inOut';

	// how far along LINE each of its points sits, 0..1
	function arrival(): number[] {
		const cum = [0];
		for (let i = 1; i < PTS.length; i++) cum.push(cum[i - 1]! + Math.hypot(PTS[i]![0]! - PTS[i - 1]![0]!, PTS[i]![1]! - PTS[i - 1]![1]!));
		const tot = cum.at(-1)!;
		return cum.map((c) => c / tot);
	}

	let stage: HTMLElement;
	// css hides the card until this flips, so the end state never flashes before the timeline
	let ready = $state(false);
	let phase = $state<'still' | 'before' | 'landed'>('still');

	$effect(() => {
		let dead = false;
		let undo = () => {};

		void loadMotion().then((m) => {
			if (dead) return;
			// older safari has no scripting query, show the finished card rather than risk a flash
			if (!m || !matchMedia('(scripting: enabled)').matches) {
				ready = true;
				return;
			}
			const { gsap } = m;
			const q = gsap.utils.selector(stage);
			const pts = q('.pt');
			const last = pts.pop()!;
			// each point pops the moment the line head passes it, inverting the ease by bisection
			const ease = gsap.parseEase(DRAW_EASE);
			const reach = arrival().map((f) => {
				let lo = 0;
				let hi = 1;
				for (let n = 0; n < 20; n++) (ease((lo + hi) / 2) < f ? (lo = (lo + hi) / 2) : (hi = (lo + hi) / 2));
				return lo * DRAW;
			});

			// holds the finished height while the row grows in, so nothing below gets pushed down
			stage.style.minHeight = `${stage.offsetHeight}px`;
			phase = 'before';
			let play = () => {};
			const ctx = gsap.context(() => {
				gsap.set(q('.enter'), { opacity: 0, y: 70, rotationX: 22, scale: 0.92, transformPerspective: 1200 });
				// real units, pathLength="1" made chrome step the offset and pop the line in whole
				for (const el of stage.querySelectorAll<SVGPathElement>('.line, .tail')) {
					const len = el.getTotalLength();
					// hidden too, the round cap still paints a dot at a fully offset dash
					gsap.set(el, { strokeDasharray: len, strokeDashoffset: len, opacity: 0 });
				}
				gsap.set([...pts, last], { scale: 0, opacity: 0, transformOrigin: '50% 50%' });
				gsap.set(q('.area, .tint, .ring'), { opacity: 0 });
				gsap.set(q('.add'), { opacity: 0, y: 14 });
				gsap.set(q('.notif'), { autoAlpha: 0, y: -40, scale: 0.9, rotation: -3 });

				const tl = gsap.timeline({
					paused: true,
					delay: 0.15,
					defaults: { ease: 'power3.out' },
					onComplete: () => {
						gsap.set([...pts, last, ...q('.enter, .line, .tail, .area, .tint, .add, .scoreval')], { clearProps: 'transform,transformOrigin,opacity,strokeDasharray,strokeDashoffset' });
						stage.style.minHeight = '';
					}
				});
				play = () => {
					if (!dead) tl.play();
				};
				tl.to(q('.enter'), { opacity: 1, duration: 0.9, ease: 'power1.inOut' }, 0)
					.to(q('.enter'), { y: 0, rotationX: 0, scale: 1, duration: 1.6, ease: 'power3.out' }, 0)
					.set(q('.line'), { opacity: 1 }, DRAW_AT)
					.to(q('.line'), { strokeDashoffset: 0, duration: DRAW, ease: DRAW_EASE }, DRAW_AT)
					.to(pts, { scale: 1, opacity: 1, duration: 0.35, ease: 'back.out(2.4)', stagger: (i) => reach[i]! }, DRAW_AT)
					.to(q('.notif'), { autoAlpha: 1, y: 0, scale: 1, rotation: 0, duration: 0.7, ease: 'back.out(1.6)' }, 1.3)
					.call(() => (phase = 'landed'), [], 1.55)
					.fromTo(q('.scoreval'), { scale: 1 }, { scale: 1.14, transformOrigin: '100% 60%', duration: 0.25, ease: 'power2.out', yoyo: true, repeat: 1, immediateRender: false }, 1.85)
					.to(q('.tint'), { opacity: 1, duration: 1.2, ease: 'power2.out' }, 1.85)
					.set(q('.tail'), { opacity: 1 }, 1.85)
					.to(q('.tail'), { strokeDashoffset: 0, duration: 0.5 }, 1.85)
					.to(q('.area'), { opacity: 1, duration: 0.9 }, 1.85)
					.to(last, { scale: 1, opacity: 1, duration: 0.45, ease: 'back.out(3)' }, 2.25)
					.fromTo(q('.ring'), { opacity: 0.9, attr: { r: 5 } }, { opacity: 0, attr: { r: 34 }, duration: 0.9, ease: 'power2.out', immediateRender: false }, 2.3)
					.to(q('.add'), { opacity: 1, y: 0, duration: 0.5 }, 2.8);
			}, stage);

			ready = true;
			// started on a busy main thread the first frames drop and the card pops in at full opacity
			const later = () => setTimeout(play, 250);
			if ('requestIdleCallback' in window) requestIdleCallback(later, { timeout: 1200 });
			else setTimeout(play, 600);
			undo = () => ctx.revert();
		});

		return () => {
			dead = true;
			undo();
		};
	});
</script>

<div class="stage" class:ready bind:this={stage} data-nosnippet>
	<div class="enter">
		<WhatIfDemo compact {phase}>
			{#snippet chart(pct)}
				{@const y = endY(pct)}
				<svg class="chart" viewBox="0 0 370 150" aria-hidden="true">
					<defs>
						<linearGradient id="hero-fade" x1="0" x2="0" y1="0" y2="1">
							<stop class="s0" offset="0" />
							<stop class="s1" offset="1" />
						</linearGradient>
					</defs>
					<path class="area" d="{LINE} L350 {y} L350 150 L10 150 Z" fill="url(#hero-fade)" />
					<path class="line" d={LINE} />
					<path class="tail" d="M318 54 L350 {y}" />
					{#each PTS as [px, py], i (i)}<circle class="pt" cx={px} cy={py} r="5" />{/each}
					<circle class="pt new" cx="350" cy={y} r="6" />
					<circle class="ring" cx="350" cy={y} r="5" />
				</svg>
			{/snippet}
		</WhatIfDemo>

		<div class="notif" aria-hidden="true">
			<span class="app">Skylight · now</span>
			<span class="msg">{EXAM.course}: {EXAM.earned} on {EXAM.name}</span>
			<span class="avg num">{EXAM.from.toFixed(1)} → {EXAM.to.toFixed(1)} <span class="up">{signed(EXAM.to - EXAM.from)}</span></span>
		</div>
	</div>
</div>

<style>
	.stage {
		position: relative;
		isolation: isolate;
	}
	.enter { position: relative; }
	@media (scripting: enabled) and (prefers-reduced-motion: no-preference) {
		.stage:not(.ready) .enter { opacity: 0; }
	}

	.chart {
		--c: var(--text);
		width: 100%;
		height: auto;
		display: block;
		overflow: visible;
	}
	.s0 { stop-color: color-mix(in srgb, var(--text) 16%, transparent); }
	.s1 { stop-color: transparent; }
	.line,
	.tail {
		fill: none;
		stroke: var(--text);
		stroke-width: 4;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	/* the segment the new grade added matches the score */
	.tail { stroke: var(--c); }
	.pt {
		fill: var(--surface);
		stroke: var(--text);
		stroke-width: 3;
	}
	.pt.new { fill: var(--c); stroke: var(--c); }
	.ring {
		fill: none;
		stroke: var(--c);
		stroke-width: 2.5;
		opacity: 0;
	}

	/* hangs off the top corner and stops above the chart */
	.notif {
		position: absolute;
		top: -54px;
		right: -26px;
		width: min(300px, 78%);
		z-index: 2;
		display: grid;
		gap: 2px;
		padding: 9px 14px;
		border-radius: var(--radius);
		background: var(--surface);
		border: 1px solid var(--border);
		box-shadow: var(--m-lift-2, 0 18px 40px rgb(0 0 0 / 0.3));
		font-size: var(--fs-sm);
		line-height: 1.35;
		pointer-events: none;
	}
	.notif .app { color: var(--text-3); }
	.notif .msg { font-weight: 600; }
	.notif .avg { color: var(--text-2); }
	.notif .up {
		margin-left: 4px;
		color: var(--text);
		font-weight: 600;
	}
	@media (max-width: 560px) {
		.stage { margin-top: 16px; }
		.notif { top: -66px; right: 8px; }
	}
</style>
