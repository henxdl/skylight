<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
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

	const DRAW = 1.1;
	const DRAW_AT = 0.35;
	const DRAW_EASE = 'power1.inOut';

	// how far along LINE each of its points sits, 0..1 (the last point belongs to TAIL)
	function arrival(): number[] {
		const seg = PTS.slice(0, -1);
		const cum = [0];
		for (let i = 1; i < seg.length; i++) cum.push(cum[i - 1]! + Math.hypot(seg[i]![0]! - seg[i - 1]![0]!, seg[i]![1]! - seg[i - 1]![1]!));
		const tot = cum.at(-1)!;
		return cum.map((c) => c / tot);
	}

	let stage: HTMLElement;
	// css hides the card until this flips, so the end state never flashes before the timeline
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
			// each point pops the moment the line head passes it, inverting the ease by bisection
			const ease = gsap.parseEase(DRAW_EASE);
			const reach = arrival().map((f) => {
				let lo = 0;
				let hi = 1;
				for (let n = 0; n < 20; n++) (ease((lo + hi) / 2) < f ? (lo = (lo + hi) / 2) : (hi = (lo + hi) / 2));
				return lo * DRAW;
			});
			const show = (v: number) => {
				score.textContent = `${v.toFixed(1)}%`;
				wk.textContent = v.toFixed(1);
			};

			// holds the finished height while the rows grow in, so nothing below gets pushed down
			stage.style.minHeight = `${stage.offsetHeight}px`;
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
				gsap.set(q('.area, .aura'), { opacity: 0 });
				gsap.set(q('.ring'), { opacity: 0 });
				// the new rows collapse to nothing instead of leaving holes, then grow in when they land
				gsap.set(q('.nrow, .ghost'), { height: 0, paddingTop: 0, paddingBottom: 0, marginBottom: 0, borderWidth: 0, opacity: 0 });
				gsap.set(q('.notif'), { autoAlpha: 0, y: -40, scale: 0.9, rotation: -3 });
				show(cur.v);

				const tl = gsap.timeline({
					paused: true,
					delay: 0.15,
					defaults: { ease: 'power3.out' },
					onComplete: () => {
						gsap.set([...gs, q('.enter')[0]!], { clearProps: 'all' });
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
					.to(q('.nrow'), { height: 'auto', paddingTop: 8, paddingBottom: 8, marginBottom: 6, opacity: 1, duration: 0.5, ease: 'power3.inOut' }, 1.55)
					.fromTo(q('.flash'), { opacity: 1 }, { opacity: 0, duration: 1.4, ease: 'power1.out' }, 1.85)
					.to(cur, { v: HERO.after, duration: 1, ease: 'power2.out', onUpdate: () => show(cur.v) }, 1.85)
					.fromTo(score, { scale: 1 }, { scale: 1.14, duration: 0.25, ease: 'power2.out', yoyo: true, repeat: 1, immediateRender: false }, 1.85)
					.to(q('.aura'), { opacity: 1, duration: 1.2, ease: 'power2.out' }, 1.85)
					.set(q('.tail'), { opacity: 1 }, 1.85)
					.to(q('.tail'), { strokeDashoffset: 0, duration: 0.5 }, 1.85)
					.to(q('.area'), { opacity: 1, duration: 0.9 }, 1.85)
					.to(last, { scale: 1, opacity: 1, duration: 0.45, ease: 'back.out(3)' }, 2.25)
					.fromTo(q('.ring'), { opacity: 0.9, attr: { r: 3 } }, { opacity: 0, attr: { r: 22 }, duration: 0.9, ease: 'power2.out', immediateRender: false }, 2.3)
					.to(q('.ghost'), { height: 'auto', paddingTop: 7, paddingBottom: 7, borderWidth: 1, opacity: 1, duration: 0.5, ease: 'power3.inOut' }, 2.8);
			}, stage);

			// the stage tips back as the hero scrolls away, the pointer tilt lives on the inner card
			const mm = gsap.matchMedia();
			mm.add('(min-width: 1000px) and (prefers-reduced-motion: no-preference)', () => {
				gsap.to(stage, {
					y: -60,
					scale: 0.9,
					rotationX: 14,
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
			// started on a busy main thread the first frames drop and the card pops in at full opacity
			const later = () => setTimeout(play, 250);
			if ('requestIdleCallback' in window) requestIdleCallback(later, { timeout: 1200 });
			else setTimeout(play, 600);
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

<div class="stage" class:ready bind:this={stage} data-nosnippet>
	<div class="aura" aria-hidden="true"></div>
	<div class="enter">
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
						<defs>
							<linearGradient id="hero-fade" x1="0" x2="0" y1="0" y2="1">
								<stop class="s0" offset="0" />
								<stop class="s1" offset="1" />
							</linearGradient>
						</defs>
						<path class="area gs" d={AREA} fill="url(#hero-fade)" />
						<path class="line gs" d={LINE} />
						<path class="tail gs" d={TAIL} />
						{#each PTS as [x, y], i (i)}
							<circle class="pt gs" class:new={i === PTS.length - 1} cx={x} cy={y} r="3.2" />
						{/each}
						<circle class="ring" cx="350" cy="34" r="3" />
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
				<span class="avg num">{HERO.before.toFixed(1)} → {HERO.after.toFixed(1)} <span class="up">+{(HERO.after - HERO.before).toFixed(1)}</span></span>
			</div>
		</div>
	</div>
</div>

<style>
	.stage {
		position: relative;
		isolation: isolate;
	}
	@media (scripting: enabled) and (prefers-reduced-motion: no-preference) {
		.stage:not(.ready) .enter, .stage:not(.ready) .aura { opacity: 0; }
	}
	/* green bloom behind the card, it swells when the new grade lands */
	.aura {
		position: absolute;
		inset: 8% -6% -4%;
		z-index: -1;
		pointer-events: none;
		border-radius: 50%;
		background: radial-gradient(closest-side, var(--m-aura, color-mix(in srgb, var(--good) 34%, transparent)), transparent);
		filter: blur(50px);
		/* own layer so the fade doesn't repaint the blur every frame */
		will-change: opacity;
	}

	.mock {
		position: relative;
		will-change: transform;
	}
	.sheet {
		padding: 0;
		overflow: hidden;
		box-shadow:
			var(--m-lift-3, 0 40px 90px rgb(0 0 0 / 0.28)),
			0 0 0 1px color-mix(in srgb, var(--text) 6%, transparent);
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
		background: var(--m-lamp, var(--border));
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
		transform-origin: right center;
		text-shadow: var(--m-score-glow, 0 0 24px color-mix(in srgb, var(--good) 45%, transparent));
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
	.s0 { stop-color: color-mix(in srgb, var(--text) 16%, transparent); }
	.s1 { stop-color: transparent; }
	.line,
	.tail {
		fill: none;
		stroke: var(--text);
		stroke-width: 2.6;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	/* the segment the new grade added is green, same as the score */
	.tail { stroke: var(--good); }
	.pt {
		fill: var(--surface);
		stroke: var(--text);
		stroke-width: 1.8;
	}
	.pt.new { fill: var(--good); stroke: var(--good); }
	.ring {
		fill: none;
		stroke: var(--good);
		stroke-width: 1.5;
		opacity: 0;
	}

	/* margins, not gap, so a row collapsed to zero height takes no room at all */
	.rows { display: grid; }
	.row:not(:last-child) { margin-bottom: 6px; }
	.row {
		position: relative;
		overflow: hidden;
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
		padding-block: 7px;
		background: transparent;
		border: 1px dashed var(--border);
		color: var(--text-3);
	}
	/* lights up when the new grade lands, then fades */
	.flash {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		background: color-mix(in srgb, var(--good) 22%, transparent);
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

	/* hangs off the top corner over the empty title bar, so it never covers the score */
	.notif {
		position: absolute;
		top: -30px;
		right: -26px;
		width: min(300px, 78%);
		z-index: 2;
		display: grid;
		gap: 2px;
		padding: 10px 14px;
		border-radius: 14px;
		background: var(--surface);
		border: 1px solid var(--border);
		box-shadow: var(--m-lift-2, 0 18px 40px rgb(0 0 0 / 0.3));
		font-size: 0.82rem;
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
	.notif .up {
		margin-left: 4px;
		color: var(--good);
		font-weight: 600;
	}

	@media (max-width: 560px) {
		.body {
			padding: 14px 14px 16px;
		}
		.notif {
			top: -26px;
			right: 8px;
		}
		.terms {
			grid-template-columns: repeat(2, 1fr);
		}
	}
</style>
