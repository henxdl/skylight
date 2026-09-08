<script lang="ts">
	import { loadMotion, tilt } from '$lib/marketing/anim';

	// one beat: a grade posts and the average moves
	// markup is the finished picture, so no js and reduced motion just see the end state
	// 60/40: .6 * 98.5 + .4 * 99.0 = 98.7, before the exam .6 * 97 + .4 * 99.0 = 97.8
	// what-if 88: .6 * 95.0 + .4 * 99.0 = 96.6 (majors 285 / 3)
	const HERO = { before: 97.8, after: 98.7, whatIf: 96.6, term1: 96.1, semester: 97.4 };

	const LINE = 'M10 120 L54 112 L98 122 L142 98 L186 90 L230 94 L274 66 L318 54';
	const TAIL = 'M318 54 L350 34';
	const AREA = `${LINE} L350 34 L350 150 L10 150 Z`;
	const PTS = [
		[10, 120],
		[54, 112],
		[98, 122],
		[142, 98],
		[186, 90],
		[230, 94],
		[274, 66],
		[318, 54],
		[350, 34]
	];

	let stage: HTMLElement;
	// until this flips, css hides the gsap-owned pieces so the finished card never flashes first
	let ready = $state(false);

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
			const score = q('.scoreval')[0]!;
			const wk = q('.wkval')[0]!;
			const pts = q('.pt');
			const last = pts.pop()!;
			const gs = q('.gs');
			const cur = { v: HERO.before };
			const show = (v: number) => {
				score.textContent = `${v.toFixed(1)}%`;
				wk.textContent = v.toFixed(1);
			};

			const ctx = gsap.context(() => {
				gsap.set(q('.line, .tail'), { strokeDashoffset: 1 });
				gsap.set([...pts, last], { scale: 0, opacity: 0, transformOrigin: '50% 50%' });
				gsap.set(q('.area, .nrow, .ghost'), { opacity: 0 });
				gsap.set(q('.nrow'), { y: -8 });
				gsap.set(q('.notif'), { autoAlpha: 0, y: -24, scale: 0.96 });
				show(cur.v);

				const tl = gsap.timeline({
					delay: 0.3,
					defaults: { ease: 'power3.out' },
					scrollTrigger: { trigger: stage, start: 'top 85%', once: true },
					onComplete: () => gsap.set(gs, { clearProps: 'all' })
				});
				tl.to(q('.line'), { strokeDashoffset: 0, duration: 1.1, ease: 'power2.inOut' }, 0)
					.to(pts, { scale: 1, opacity: 1, duration: 0.35, ease: 'back.out(2)', stagger: 0.06 }, 0.3)
					.to(q('.notif'), { autoAlpha: 1, y: 0, scale: 1, duration: 0.55, ease: 'expo.out' }, 1.1)
					.to(q('.nrow'), { opacity: 1, y: 0, duration: 0.45 }, 1.5)
					.fromTo(q('.flash'), { opacity: 1 }, { opacity: 0, duration: 1.2, ease: 'power1.out' }, 1.5)
					.to(cur, { v: HERO.after, duration: 0.9, ease: 'power2.out', onUpdate: () => show(cur.v) }, 1.6)
					.to(q('.tail'), { strokeDashoffset: 0, duration: 0.6 }, 1.6)
					.to(q('.area'), { opacity: 1, duration: 0.8 }, 1.6)
					.to(last, { scale: 1, opacity: 1, duration: 0.4, ease: 'back.out(2.2)' }, 2)
					.to(q('.notif'), { autoAlpha: 0, y: -10, duration: 0.35, ease: 'power2.in' }, 2.4)
					.to(q('.ghost'), { opacity: 1, duration: 0.4 }, 2.6);
			}, stage);

			// the stage drifts back as the hero scrolls away, the pointer tilt lives on the inner card
			const mm = gsap.matchMedia();
			mm.add('(min-width: 1000px) and (prefers-reduced-motion: no-preference)', () => {
				gsap.to(stage, {
					y: -40,
					scale: 0.96,
					rotationX: 6,
					transformPerspective: 1100,
					ease: 'none',
					scrollTrigger: {
						trigger: stage.closest('.hero') ?? stage,
						start: 'top top',
						end: 'bottom top',
						scrub: 0.6
					}
				});
			});

			ready = true;
			undo = () => {
				mm.revert();
				ctx.revert();
				show(HERO.after);
			};
		});

		return () => {
			dead = true;
			undo();
		};
	});
</script>

<div class="stage" class:ready bind:this={stage}>
	<div class="mock" use:tilt={{ max: 5 }}>
		<div class="card sheet">
			<div class="sheettop">
				<span class="lamp"></span><span class="lamp"></span><span class="lamp"></span>
				<span class="crumb">Dashboard / AP Calculus BC</span>
			</div>

			<div class="body">
				<div class="hdr">
					<div>
						<p class="cname">AP Calculus BC</p>
						<p class="faint">Period 1 · 9 Weeks 2</p>
					</div>
					<div class="score">
						<strong class="num scoreval">{HERO.after.toFixed(1)}%</strong>
						<span class="letter">A</span>
					</div>
				</div>

				<svg class="chart" viewBox="0 0 360 150" role="img" aria-label="A sample course grade rising from about 93 percent to {HERO.after} percent over the grading period">
					<g class="grid" aria-hidden="true">
						<line x1="10" x2="350" y1="36" y2="36" />
						<line x1="10" x2="350" y1="76" y2="76" />
						<line x1="10" x2="350" y1="116" y2="116" />
					</g>
					<path class="area gs" d={AREA} />
					<path class="line gs" d={LINE} pathLength="1" />
					<path class="tail gs" d={TAIL} pathLength="1" />
					{#each PTS as [x, y], i (i)}
						<circle class="pt gs" cx={x} cy={y} r="3.2" />
					{/each}
				</svg>

				<div class="rows">
					<div class="row nrow gs">
						<span class="flash" aria-hidden="true"></span>
						<span class="what">Unit 2 Exam</span>
						<span class="cat">Major · 60%</span>
						<span class="pill good">100 / 100</span>
					</div>
					<div class="row">
						<span class="what">Derivative quiz</span>
						<span class="cat">Minor · 40%</span>
						<span class="pill">49 / 50</span>
					</div>
					<div class="row ghost gs">
						<span class="what">What-if: next test <span class="res num">{HERO.whatIf.toFixed(1)}</span></span>
						<span class="cat">Major · 60%</span>
						<span class="pill dashed">88 / 100</span>
					</div>
				</div>

				<div class="terms">
					<div><span class="faint">9 Weeks 1</span><strong class="num">{HERO.term1.toFixed(1)}</strong></div>
					<div><span class="faint">9 Weeks 2</span><strong class="num wkval">{HERO.after.toFixed(1)}</strong></div>
					<div><span class="faint">Sem. exam</span><strong class="faint">–</strong></div>
					<div><span class="faint">Semester</span><strong class="num">{HERO.semester.toFixed(1)}</strong></div>
				</div>
			</div>
		</div>

		<div class="notif" aria-hidden="true">
			<span class="app">Skylight · now</span>
			<span class="msg">AP Calculus BC: 100 on Unit 2 Exam</span>
			<span class="avg num">{HERO.before.toFixed(1)} → {HERO.after.toFixed(1)}</span>
		</div>
	</div>
</div>

<style>
	.stage {
		position: relative;
		isolation: isolate;
	}
	@media (scripting: enabled) and (prefers-reduced-motion: no-preference) {
		.stage:not(.ready) .gs { opacity: 0; }
	}

	.mock {
		position: relative;
		will-change: transform;
	}
	.sheet {
		padding: 0;
		overflow: hidden;
		box-shadow: 0 30px 70px rgb(0 0 0 / 0.16);
		animation: rise 0.8s 0.1s cubic-bezier(0.2, 0.7, 0.2, 1) both;
	}
	.sheettop {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 11px 14px;
		border-bottom: 1px solid var(--border);
		background: var(--surface-2);
	}
	.lamp {
		width: 9px;
		height: 9px;
		border-radius: 50%;
		background: var(--border);
	}
	.crumb {
		margin-left: 10px;
		font-size: 0.74rem;
		color: var(--text-3);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.body {
		padding: 18px 20px 20px;
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.hdr {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 14px;
	}
	.hdr .cname {
		font-size: 1.05rem;
		font-weight: 600;
		letter-spacing: -0.01em;
		margin: 0;
	}
	.hdr .faint {
		margin: 3px 0 0;
		font-size: 0.8rem;
	}
	.score {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.score strong {
		font-size: 1.85rem;
		font-weight: 700;
		letter-spacing: -0.03em;
		color: var(--good);
		line-height: 1;
		font-variant-numeric: tabular-nums;
	}
	.letter {
		width: 30px;
		height: 30px;
		display: grid;
		place-items: center;
		border-radius: 9px;
		background: color-mix(in srgb, var(--good) 16%, transparent);
		color: var(--good);
		font-weight: 700;
		font-size: 0.95rem;
	}

	.chart {
		width: 100%;
		height: auto;
		display: block;
		overflow: visible;
	}
	.grid line {
		stroke: var(--border);
		stroke-width: 1;
	}
	.area {
		fill: color-mix(in srgb, var(--text) 8%, transparent);
	}
	.line,
	.tail {
		fill: none;
		stroke: var(--text);
		stroke-width: 2.6;
		stroke-linecap: round;
		stroke-linejoin: round;
		stroke-dasharray: 1;
	}
	.pt {
		fill: var(--surface);
		stroke: var(--text);
		stroke-width: 1.8;
	}

	.rows {
		display: grid;
		gap: 6px;
	}
	.row {
		position: relative;
		display: grid;
		grid-template-columns: 1fr auto auto;
		align-items: center;
		gap: 10px;
		padding: 8px 10px;
		border-radius: 10px;
		background: var(--surface-2);
		font-size: 0.82rem;
	}
	.row.ghost {
		background: transparent;
		border: 1px dashed var(--border);
		color: var(--text-3);
	}
	/* lights up when the new grade lands, then fades */
	.flash {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		background: color-mix(in srgb, var(--text) 12%, transparent);
		opacity: 0;
		pointer-events: none;
	}
	.res {
		margin-left: 6px;
		color: var(--text-2);
		font-weight: 600;
	}
	.cat {
		font-size: 0.72rem;
		color: var(--text-3);
		white-space: nowrap;
	}
	.pill {
		font-variant-numeric: tabular-nums;
		font-weight: 600;
		padding: 2px 8px;
		border-radius: 999px;
		background: var(--surface);
		border: 1px solid var(--border);
		white-space: nowrap;
	}
	.pill.good {
		border-color: var(--text-3);
	}
	.pill.dashed {
		border-style: dashed;
		background: transparent;
	}

	.terms {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 8px;
		padding-top: 12px;
		border-top: 1px solid var(--border);
	}
	.terms div {
		display: flex;
		flex-direction: column;
		gap: 3px;
		font-size: 0.72rem;
	}
	.terms strong {
		font-size: 0.95rem;
		font-weight: 600;
	}

	/* hidden until the timeline drops it in, it isn't part of the finished picture */
	.notif {
		position: absolute;
		top: 52px;
		left: 16px;
		right: 16px;
		z-index: 2;
		display: grid;
		gap: 2px;
		padding: 10px 14px;
		border-radius: 14px;
		background: var(--surface);
		border: 1px solid var(--border);
		box-shadow: 0 12px 30px rgb(0 0 0 / 0.16);
		font-size: 0.82rem;
		opacity: 0;
		visibility: hidden;
		pointer-events: none;
	}
	.notif .app {
		font-size: 0.7rem;
		color: var(--text-3);
	}
	.notif .msg {
		font-weight: 600;
	}
	.notif .avg {
		color: var(--text-2);
		font-variant-numeric: tabular-nums;
	}

	@media (max-width: 560px) {
		.body {
			padding: 14px 14px 16px;
		}
		.notif {
			left: 8px;
			right: 8px;
		}
		.terms {
			grid-template-columns: repeat(2, 1fr);
		}
	}
</style>
