<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import Logo from '$lib/marketing/Logo.svelte';
	import { loadMotion } from '$lib/marketing/anim';
	import { FRAMES, HOLD, poseAt, type PhonePose } from '$lib/marketing/phonePose';
	import { reducedMotion } from '$lib/motion';
	import { dev } from '$app/environment';

	// same title/body shape describeEvent sends, so the mock reads like a real push
	const PUSHES = [
		{
			course: 'AP Calculus BC',
			body: '100 on Unit 2 Exam · Class grade 97.3% → 98.2% (+0.90)',
			when: 'now'
		},
		{
			course: 'AP Physics 1',
			body: '96 on Lab report · Class grade 87.4% → 88.2% (+0.80)',
			when: '4m ago'
		},
		{
			course: 'English III',
			body: '88 on Essay 2 · Class grade 95.4% → 94.9% (−0.50)',
			when: '1h ago'
		}
	];

	// visitor's local time in their locale's format (no am/pm), ticking on the minute
	// 9:41 until the script runs and in the frame renderer, so frames stay the same
	let now = $state<Date | null>(null);
	const time = $derived(
		now
			? now
					.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
					.replace(/\s?[ap]\.?m\.?$/i, '')
			: '9:41'
	);
	const day = $derived(
		now
			? now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
			: 'Thursday, September 18'
	);
	// the rim stroke fills the colon's small dots solid, so separators get a thinner one
	const parts = $derived(
		time
			.split(/(\D+)/)
			.filter((p) => p !== '')
			.map((p) => ({ p, sep: /\D/.test(p) }))
	);
	$effect(() => {
		if (dev && location.search.includes('still')) return;
		let t: ReturnType<typeof setTimeout>;
		const tick = () => {
			now = new Date();
			t = setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
		};
		tick();
		return () => clearTimeout(t);
	});

	// the glass clock refracts the wallpaper, so it needs to know where it sits on it
	let clock: HTMLElement;
	let cy = $state(0);
	$effect(() => {
		const ro = new ResizeObserver(() => (cy = clock.offsetTop));
		ro.observe(screen);
		return () => ro.disconnect();
	});

	let scene: HTMLElement;
	let host: HTMLElement;
	let box: HTMLElement;
	let screen: HTMLElement;
	let seq: HTMLCanvasElement;
	// static: the flat front (no js, reduced motion); live: three.js;
	// frames: the pre-rendered turn for machines too slow to render it
	let mode = $state<'static' | 'live' | 'frames'>('static');
	// frames mode hands back to the static front once the turn is done, so the pushes animate live
	let done = $state(false);

	const isLight = () => ['light', 'paper'].includes(document.documentElement.dataset.theme ?? '');
	const weak = () => {
		if (dev && location.search.includes('phone=frames')) return true;
		const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
		if (mem != null && mem <= 2) return true;
		try {
			return !document.createElement('canvas').getContext('webgl2');
		} catch {
			return true;
		}
	};

	// coarse to fine, ends and every 16th frame first then halving the gap, so playback starts early
	const ORDER = (() => {
		const out = [0, FRAMES - 1];
		const seen = new Set(out);
		for (let step = 16; step >= 1; step /= 2)
			for (let i = 0; i < FRAMES; i += step) if (!seen.has(i)) (seen.add(i), out.push(i));
		return out;
	})();

	// fills the frame slots for the current theme as they decode; resolves once the first pass is in
	function loadFrames(
		light: boolean,
		slots: (HTMLImageElement | undefined)[],
		onFrame: () => void
	): Promise<void> {
		const dir = light ? 'light' : 'dark';
		let next = 0;
		let first: () => void = () => {};
		const ready = new Promise<void>((ok) => (first = ok));
		const pump = async () => {
			while (next < ORDER.length) {
				const i = ORDER[next++]!;
				const im = new Image();
				im.src = `/marketing/phone/${dir}/${String(i).padStart(3, '0')}.webp`;
				try {
					await im.decode();
				} catch {
					continue;
				}
				slots[i] = im;
				onFrame();
				if (next >= FRAMES / 16) first();
			}
			first();
		};
		for (let k = 0; k < 6; k++) void pump();
		return ready;
	}

	// the loaded frame closest to i, so a gap that hasn't arrived yet just shows its neighbour
	function nearest(
		slots: (HTMLImageElement | undefined)[],
		i: number
	): HTMLImageElement | undefined {
		for (let d = 0; d < FRAMES; d++) {
			const im = slots[i - d] ?? slots[i + d];
			if (im) return im;
		}
		return undefined;
	}

	const DEG = Math.PI / 180;
	// time constant for the turn to catch up with the scroll, just enough to smooth wheel steps
	const CATCH_S = 0.12;
	// scrolled back above this share of the pin, the finished sequence rewinds
	const RESET_AT = 0.9;
	const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

	function face(p: PhonePose): void {
		const off = clamp(Math.abs(p.ry) / 60);
		const ry = clamp(p.ry, -90, 20);
		const st = screen.style;
		st.setProperty('--dim', (0.33 * off * off).toFixed(3));
		st.setProperty('--glare', `${(115 + 1.72 * ry + 1.5 * p.rx).toFixed(1)}%`);
		st.setProperty('--gs', (1 + 0.9 * Math.sin(Math.PI * clamp(-ry / 90))).toFixed(3));
	}

	function look(p: PhonePose): void {
		const lift = clamp(((1 - p.s) / 0.16) * 0.7 + (Math.abs(p.y) / 0.27) * 0.3);
		const w = (0.4 + 0.6 * Math.abs(Math.cos(p.ry * DEG))) * (1 + 0.45 * lift);
		// the phone's bottom swings sideways with rz; 1.42 is half its height over the floor's width
		const x = (Math.sin(p.rz * DEG) * 1.42 * p.s + Math.sin(p.ry * DEG) * 0.06) * 100;
		const st = scene.style;
		st.setProperty('--fx', `${x.toFixed(2)}%`);
		st.setProperty('--fw', w.toFixed(3));
		st.setProperty('--fb', `${(8 + 14 * lift).toFixed(1)}px`);
		st.setProperty('--fo', (1 - 0.55 * lift).toFixed(3));
		st.setProperty('--fr', `${(-0.5 * p.rz).toFixed(2)}deg`);
		st.setProperty('--sw', `${((p.ry / 180) * 10).toFixed(2)}%`);
	}

	const INTRO_MS = 5500;

	function near(el: Element): Promise<void> {
		return new Promise((ok) => {
			const io = new IntersectionObserver(
				([e]) => {
					if (!e?.isIntersecting) return;
					io.disconnect();
					const idle = () => {
						removeEventListener('scroll', idle);
						clearTimeout(t);
						if ('requestIdleCallback' in window) requestIdleCallback(() => ok(), { timeout: 600 });
						else setTimeout(ok, 50);
					};
					// tall screens start with the phone in range, so the intro finishes first
					const t = setTimeout(idle, Math.max(0, INTRO_MS - performance.now()));
					addEventListener('scroll', idle, { passive: true, once: true });
				},
				{ rootMargin: '100% 0px' }
			);
			io.observe(el);
		});
	}

	$effect(() => {
		let dead = false;
		let undo = () => {};

		void loadMotion().then(async (m) => {
			if (dead || !m) return;
			const { gsap, ScrollTrigger } = m;
			const q = gsap.utils.selector(scene);
			let show: (t: number, p: PhonePose) => void = () => {};
			let retheme: () => void = () => {};
			let stop = () => {};

			const useFrames = async () => {
				let slots: (HTMLImageElement | undefined)[] = [];
				const g = seq.getContext('2d')!;
				let last = 0;
				let shown: HTMLImageElement | undefined;
				let queued = false;
				// at most one blit per display frame, a fast scroll skips to wherever it is
				const paint = () => {
					queued = false;
					const im = nearest(slots, Math.round(last * (FRAMES - 1)));
					if (!im || im === shown) return;
					shown = im;
					if (seq.width !== im.naturalWidth) seq.width = im.naturalWidth;
					if (seq.height !== im.naturalHeight) seq.height = im.naturalHeight;
					g.clearRect(0, 0, seq.width, seq.height);
					g.drawImage(im, 0, 0);
				};
				const blit = () => {
					if (!queued) ((queued = true), requestAnimationFrame(paint));
				};
				show = (t, p) => {
					last = t;
					done = t >= 0.999;
					blit();
					look(p);
				};
				const lit = isLight();
				await loadFrames(lit, slots, blit);
				if (dead) return;
				retheme = () => {
					slots = [];
					shown = undefined;
					void loadFrames(isLight(), slots, blit);
				};
				// the theme observer isn't attached yet, a switch during the first load would be lost
				if (isLight() !== lit) retheme();
				mode = 'frames';
			};

			// three.js setup blocks the main thread for a while, which froze the hero intro mid-way
			await near(scene);
			if (dead) return;
			if (weak()) await useFrames().catch(() => {});
			else {
				try {
					const { mountPhone } = await import('./phone3d');
					if (dead) return;
					const view = await mountPhone(host, box, screen, isLight());
					if (dead) return view.destroy();
					view.theme(isLight());
					// the frame capture renders live however slow the machine is while it's busy
					if (view.slow && !(dev && location.search.includes('still'))) {
						console.info('phone: gpu too slow, using frames');
						view.destroy();
						await useFrames().catch(() => {});
					} else {
						show = (_t, p) => {
							view.pose(p);
							face(p);
							look(p);
						};
						retheme = () => view.theme(isLight());
						stop = () => view.destroy();
						mode = 'live';
					}
				} catch (e) {
					console.warn(
						'phone: 3d failed, using frames',
						e instanceof Error ? e.name : typeof e,
						e instanceof Error ? e.message.slice(0, 200) : ''
					);
					await useFrames().catch(() => {});
				}
			}
			if (dead || mode === 'static') return stop();

			// the dev frame renderer pins the pose directly, scrolling stops driving it
			let pinned: number | null = null;
			let cur = 0;
			let seen = false;
			let amp = 0;
			let raf = 0;
			let prev = 0;
			const lean = { x: 0, y: 0 };
			const aim = { x: 0, y: 0 };
			const resting = () =>
				mode === 'live' && pinned === null && seen && cur >= 0.999 && !reducedMotion();
			const idle = (p: PhonePose, now: number): PhonePose => {
				if (pinned !== null || amp < 0.001) return p;
				const s = (now / 1000) * Math.PI * 2;
				return {
					ry: p.ry + amp * (1.5 * Math.sin(s / 7) + 4 * lean.x),
					rx: p.rx + amp * (Math.sin(s / 8.3 + 1) + 3 * lean.y),
					rz: p.rz,
					y: p.y + amp * 0.006 * Math.sin(s / 6.5 + 2),
					s: p.s
				};
			};
			const tick = (now: number) => {
				const dt = Math.min(0.1, (now - prev) / 1000);
				prev = now;
				const on = resting();
				amp += ((on ? 1 : 0) - amp) * (1 - Math.exp(-dt / (on ? 0.8 : 0.15)));
				const k = 1 - Math.exp(-dt / 0.35);
				lean.x += (aim.x - lean.x) * k;
				lean.y += (aim.y - lean.y) * k;
				show(cur, idle(poseAt(cur), now));
				raf = on || amp > 0.001 ? requestAnimationFrame(tick) : 0;
			};
			const wake = () => {
				if (raf || !resting()) return;
				prev = performance.now();
				raf = requestAnimationFrame(tick);
			};
			const draw = (t: number) => {
				cur = t;
				if (!raf) show(t, idle(poseAt(t), performance.now()));
				wake();
			};
			if (dev)
				(window as Window & { __phone?: (t: number) => void }).__phone = (t) => {
					pinned = t;
					cancelAnimationFrame(raf);
					raf = 0;
					amp = 0;
					draw(t);
				};

			const io = new IntersectionObserver(([e]) => {
				seen = !!e?.isIntersecting;
				wake();
			});
			io.observe(scene);
			const move = (e: PointerEvent) => {
				if (!seen) return;
				const r = scene.getBoundingClientRect();
				aim.x = clamp((e.clientX - (r.left + r.width / 2)) / (innerWidth / 2), -1);
				aim.y = clamp((e.clientY - (r.top + r.height / 2)) / (innerHeight / 2), -1);
			};
			const away = () => {
				aim.x = 0;
				aim.y = 0;
			};
			const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
			if (fine) {
				addEventListener('pointermove', move, { passive: true });
				document.documentElement.addEventListener('pointerleave', away);
			}

			const mo = new MutationObserver(retheme);
			mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

			const band = scene.closest<HTMLElement>('.phoneband');
			draw(0);
			const mm = gsap.matchMedia(scene);
			if (band)
				mm.add('(min-width: 900px)', () => {
					const at = () => (band.offsetHeight > innerHeight ? 'top top' : 'center center');
					const pre = { t: 0 };
					const turn = { t: 0 };
					const render = () =>
						draw(pinned ?? (turn.t > 0 ? HOLD + (1 - HOLD) * turn.t : HOLD * pre.t));
					gsap.to(pre, {
						t: 1,
						ease: 'none',
						onUpdate: render,
						scrollTrigger: {
							trigger: band,
							start: 'top bottom',
							end: at,
							scrub: 1,
							invalidateOnRefresh: true
						}
					});
					const pushes = q('.push');
					const [first, ...rest] = pushes;
					const win = q('.appwin')[0]!;
					const shot = win.querySelector('img')!;
					// the app grows out of the notification's own box, as ios opens one from a tap
					const from = () => {
						let x = 0;
						let y = 0;
						for (
							let el: HTMLElement | null = first!;
							el && el !== screen;
							el = el.offsetParent as HTMLElement | null
						) {
							x += el.offsetLeft;
							y += el.offsetTop;
						}
						return {
							t: y,
							l: x,
							r: screen.offsetWidth - x - first!.offsetWidth,
							b: screen.offsetHeight - y - first!.offsetHeight,
							rad: first!.offsetHeight * 0.3
						};
					};
					const open = { p: 0 };
					const grow = () => {
						const f = from();
						const k = 1 - open.p;
						const rad = f.rad + (screen.offsetWidth * 0.16 - f.rad) * open.p;
						win.style.clipPath = `inset(${f.t * k}px ${f.r * k}px ${f.b * k}px ${f.l * k}px round ${rad}px)`;
						shot.style.transformOrigin = `${f.l + first!.offsetWidth / 2}px ${f.t + first!.offsetHeight / 2}px`;
						shot.style.transform = `scale(${0.9 + 0.1 * open.p})`;
					};
					const seq = gsap.timeline({ paused: true, defaults: { ease: 'power2.out' } });
					// oldest first, so the newest lands last on top like a real stack
					[...pushes]
						.reverse()
						.forEach((el, i) =>
							seq.fromTo(
								el,
								{ autoAlpha: 0, y: -14, scale: 0.94 },
								{ autoAlpha: 1, y: 0, scale: 1, duration: 0.5, ease: 'back.out(1.6)' },
								0.1 + i * 0.4
							)
						);
					const tap = 1.9;
					seq.to(first!, { scale: 0.96, duration: 0.12 }, tap)
						.set(win, { autoAlpha: 1 }, tap + 0.12)
						.fromTo(open, { p: 0 }, { p: 1, duration: 0.62, ease: 'expo.out', onUpdate: grow }, tap + 0.12)
						.to(first!, { autoAlpha: 0, duration: 0.14 }, tap + 0.12)
						.to(
							[q('.lock'), q('.dock'), rest, q('.wall')].flat(),
							{ scale: 0.94, autoAlpha: 0, duration: 0.4 },
							tap + 0.12
						)
						.to({}, { duration: 0.5 });

					// scroll only turns the phone, the rest plays on its own clock once it's round
					const still = reducedMotion();
					const pin = ScrollTrigger.create({
						trigger: band,
						start: at,
						end: () => `+=${Math.round(innerHeight * 1.2)}`,
						pin: band,
						anticipatePin: 1,
						invalidateOnRefresh: true
					});
					// its own frame loop reading the scroll directly: gsap's ticker sleeps when idle
					let last = performance.now();
					let loop = 0;
					let played = false;
					const follow = (now: number) => {
						loop = requestAnimationFrame(follow);
						const dt = Math.max(0, Math.min(now - last, 50)) / 1000;
						last = now;
						const want = clamp((pin.scroll() - pin.start) / (pin.end - pin.start));
						// offscreen or reduced motion just lands, there is nothing to watch
						const live = seen && !still;
						if (turn.t !== want) {
							const k = live ? 1 - Math.exp(-dt / CATCH_S) : 1;
							turn.t += (want - turn.t) * k;
							if (Math.abs(want - turn.t) < 0.001) turn.t = want;
							render();
						}
						if (!played && turn.t >= 1) {
							played = true;
							if (live) seq.timeScale(1).play();
							else seq.progress(1);
						} else if (played && want < RESET_AT) {
							played = false;
							// the window shrinks back into the notification, quicker than it came
							if (live) seq.timeScale(2).reverse();
							else seq.progress(0);
						}
					};
					loop = requestAnimationFrame(follow);
					return () => cancelAnimationFrame(loop);
				});
			mm.add(band ? '(max-width: 899.98px)' : 'all', () => {
				const prog = { t: 0 };
				gsap.to(prog, {
					t: 1,
					ease: 'none',
					onUpdate: () => draw(pinned ?? prog.t),
					scrollTrigger: { trigger: scene, start: 'top bottom', end: 'center 45%', scrub: 1 }
				});
				// the pushes arrive once it faces you
				gsap.from(q('.push'), {
					y: 30,
					scale: 0.92,
					opacity: 0,
					duration: 0.8,
					ease: 'back.out(1.5)',
					stagger: 0.16,
					scrollTrigger: { trigger: scene, start: 'center 45%', once: true }
				});
			});
			undo = () => {
				mm.revert();
				io.disconnect();
				cancelAnimationFrame(raf);
				removeEventListener('pointermove', move);
				document.documentElement.removeEventListener('pointerleave', away);
				mo.disconnect();
				stop();
				mode = 'static';
			};
		});

		return () => {
			dead = true;
			undo();
		};
	});
</script>

<div
	class="scene"
	class:live={mode === 'live'}
	class:frames={mode === 'frames'}
	class:done
	bind:this={scene}
	data-nosnippet
>
	<div class="host" bind:this={host} aria-hidden="true"></div>
	<canvas class="seq" bind:this={seq} aria-hidden="true"></canvas>
	<div
		class="phone"
		bind:this={box}
		role="img"
		aria-label="An iPhone lock screen showing three Skylight notifications. The first reads 'AP Calculus BC: 100 on Unit 2 Exam, class grade 97.8% to 98.7%, up 0.90'"
	>
		<div class="face front">
			<div class="screen" bind:this={screen}>
				<img class="wall dk" src="/marketing/wall-dark.webp" alt="" />
				<img class="wall lt" src="/marketing/wall-light.webp" alt="" />

				<div class="status" aria-hidden="true">
					<span class="st-time">{time}</span>
					<span class="st-icons">
						<svg viewBox="0 0 18 12"
							><rect x="0" y="8" width="3" height="4" rx="1" /><rect
								x="5"
								y="5.5"
								width="3"
								height="6.5"
								rx="1"
							/><rect x="10" y="3" width="3" height="9" rx="1" /><rect
								x="15"
								y="0"
								width="3"
								height="12"
								rx="1"
							/></svg
						>
						<svg viewBox="0 0 16 12"
							><path
								d="M8 2.2c2.4 0 4.6.9 6.2 2.5l1.2-1.2A10.5 10.5 0 0 0 8 .5 10.5 10.5 0 0 0 .6 3.5l1.2 1.2A8.8 8.8 0 0 1 8 2.2Zm0 3.4c1.5 0 2.9.6 3.9 1.6l1.2-1.2A7.2 7.2 0 0 0 8 3.9a7.2 7.2 0 0 0-5.1 2.1l1.2 1.2c1-1 2.4-1.6 3.9-1.6Zm0 3.4c.6 0 1.2.2 1.6.7L8 11.5 6.4 9.7c.4-.5 1-.7 1.6-.7Z"
							/></svg
						>
						<span class="batt"><span class="lvl"></span></span>
					</span>
				</div>

				<div class="lock" aria-hidden="true">
					<svg viewBox="0 0 12 16"
						><path
							d="M3 7V5a3 3 0 0 1 6 0v2"
							fill="none"
							stroke="currentColor"
							stroke-width="1.6"
						/><rect x="0.5" y="7" width="11" height="8.5" rx="2" /></svg
					>
					<span class="day">{day}</span>
					<span class="clock" bind:this={clock} style:--cy="{cy}px">
						<span class="refract">{time}</span>
						<span class="rim"
							>{#each parts as x, i (i)}{#if x.sep}<span class="sep">{x.p}</span
									>{:else}{x.p}{/if}{/each}</span
						>
					</span>
				</div>

				<ul class="pushes">
					{#each PUSHES as p (p.course)}
						<li class="push">
							<span class="icon"><Logo size={34} /></span>
							<span class="txt">
								<span class="top"
									><strong>{p.course}</strong><span class="when">{p.when}</span></span
								>
								<span class="body">{p.body}</span>
							</span>
						</li>
					{/each}
				</ul>

				<div class="dock" aria-hidden="true">
					<!-- traced after sf symbols' flashlight.off.fill and camera.fill -->
					<span class="round"
						><svg class="torch" viewBox="0 0 12 24"
							><path
								d="M1 0h10a1 1 0 0 1 1 1v2.2c0 .5-.2 1-.5 1.4L9.5 7.5h-7L.5 4.6C.2 4.2 0 3.7 0 3.2V1a1 1 0 0 1 1-1Z"
							/><path
								fill-rule="evenodd"
								d="M4.1 8.5h3.8a1.6 1.6 0 0 1 1.6 1.6v12.3A1.6 1.6 0 0 1 7.9 24H4.1a1.6 1.6 0 0 1-1.6-1.6V10.1a1.6 1.6 0 0 1 1.6-1.6ZM6 11.6a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8Z"
							/></svg
						></span
					>
					<span class="round"
						><svg class="cam" viewBox="0 0 24 18"
							><path
								fill-rule="evenodd"
								d="M8.3 0h7.4c.7 0 1.3.4 1.6 1l.9 1.6H21a3 3 0 0 1 3 3V15a3 3 0 0 1-3 3H3a3 3 0 0 1-3-3V5.6a3 3 0 0 1 3-3h2.8L6.7 1c.3-.6.9-1 1.6-1ZM12 5.1a4.9 4.9 0 1 0 0 9.8 4.9 4.9 0 0 0 0-9.8Zm0 1.5a3.4 3.4 0 1 1 0 6.8 3.4 3.4 0 0 1 0-6.8Z"
							/></svg
						></span
					>
				</div>
				<!-- the real class sheet, captured from the app's sample-data mode at phone size -->
				<div class="appwin" aria-hidden="true">
					<img src="/marketing/app-course.webp" alt="" loading="lazy" />
				</div>
				<span class="home" aria-hidden="true"></span>
				<span class="glare" aria-hidden="true"></span>
				<span class="dim" aria-hidden="true"></span>
			</div>

			<!-- apple's own bezel png (design resources), screen opening and island line up with .screen -->
			<img class="bezel dk" src="/marketing/iphone-18-pro-black.webp" alt="" />
			<img class="bezel lt" src="/marketing/iphone-18-pro-silver.webp" alt="" />
		</div>
	</div>
	<span class="floor" aria-hidden="true"></span>
</div>

<style>
	/* fixed colours, not theme tokens: the screen belongs to a real product, black on dark themes and
	   silver on light ones, matching the bezel that's showing */
	.scene {
		--ink: #ffffff;
		--ink-2: rgb(255 255 255 / 0.6);
		/* ios lock screen notification glass over a dark wallpaper */
		--glass: rgb(128 128 132 / 0.38);
		--glass-edge: rgb(255 255 255 / 0.22);
		--wall: url('/marketing/wall-dark.webp');
		--warm: #ffb27a;
		--cool: #9cc8ff;
		--spill: 7%;
		--contact: rgb(0 0 0 / 0.45);
		--sheet: rgb(14 14 16 / 0.72);
		--ok: #30d158;
		--fx: 0%;
		--fw: 1;
		--fb: 8px;
		--fo: 1;
		--fr: 0deg;
		--sw: 0%;
		position: relative;
		width: min(310px, 100%);
	}
	:global(:root[data-theme='light']) .scene,
	:global(:root[data-theme='paper']) .scene {
		--wall: url('/marketing/wall-light.webp');
		--glass: rgb(250 250 252 / 0.55);
		--glass-edge: rgb(255 255 255 / 0.7);
		--ink: #000000;
		--ink-2: rgb(0 0 0 / 0.5);
		--sheet: rgb(242 242 247 / 0.82);
		--ok: #248a3d;
	}
	:global(:root[data-theme='light']) .scene {
		--spill: 17%;
		--contact: rgb(30 42 64 / 0.3);
	}
	.lt {
		display: none;
	}
	.wall.lt {
		display: none;
	}
	:global(:root[data-theme='light']) .lt,
	:global(:root[data-theme='paper']) .lt {
		display: block;
	}
	:global(:root[data-theme='light']) .dk,
	:global(:root[data-theme='paper']) .dk {
		display: none;
	}

	/* the png is 1350x2760, the screen below is placed in its pixel grid as percentages */
	.phone {
		position: relative;
		aspect-ratio: 1350 / 2760;
	}
	.face {
		position: absolute;
		inset: 0;
	}
	.bezel {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
		user-select: none;
	}

	/* the 3d canvas and the frame sequence overhang the phone's box so it has room to turn and rise;
	   symmetric, so the phone's centre is the canvas centre */
	.host,
	.seq {
		position: absolute;
		left: -45%;
		right: -45%;
		top: -22%;
		bottom: -22%;
		pointer-events: none;
	}
	.seq {
		width: 190%;
		height: 144%;
		display: none;
	}
	.host :global(canvas),
	.host :global(.layer) {
		position: absolute;
		inset: 0;
	}
	/* live: the html screen has moved into the 3d view, the flat bezel steps aside (visibility, so the
	   theme rules that swap black and silver bezels with display don't bring it back) */
	.live .bezel {
		visibility: hidden;
	}
	/* frames: the sequence shows the turn, then hands back to the flat front for the pushes */
	.frames .seq {
		display: block;
	}
	.frames .phone {
		visibility: hidden;
	}
	.frames.done .seq {
		display: none;
	}
	.frames.done .phone {
		visibility: visible;
	}

	/* screen opening in the png: x 72..1278, y 69..2691, corners ~190px */
	.screen {
		position: absolute;
		left: 5.333%;
		top: 2.5%;
		width: 89.333%;
		height: 95%;
		border-radius: 15.8% / 7.3%;
		overflow: hidden;
		display: flex;
		flex-direction: column;
		color: var(--ink);
		container-type: inline-size;
		/* glare position and strength follow the pose; a faint corner glint at rest */
		--glare: 115%;
		--gs: 1;
		--dim: 0;
		font-family:
			'Skylight Lock',
			-apple-system,
			'SF Pro Display',
			'SF Pro Text',
			BlinkMacSystemFont,
			system-ui,
			'Segoe UI',
			sans-serif;
		-webkit-font-smoothing: antialiased;
		isolation: isolate;
	}
	.wall {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		z-index: -1;
	}

	/* island sits at y 42..152 of the screen, the status bar is centred on it */
	.status {
		position: relative;
		z-index: 2;
		display: flex;
		justify-content: space-between;
		align-items: center;
		height: 16cqw;
		padding: 0 7.6cqw 0 11cqw;
		font-size: 4.5cqw;
		font-weight: 600;
		letter-spacing: -0.01em;
	}
	.st-icons {
		display: flex;
		align-items: center;
		gap: 1.5cqw;
	}
	.st-icons svg {
		fill: var(--ink);
		width: 5cqw;
		height: auto;
	}
	.batt {
		position: relative;
		width: 7.2cqw;
		height: 3.5cqw;
		border-radius: 1.1cqw;
		border: 1px solid color-mix(in srgb, var(--ink) 45%, transparent);
		padding: 0.45cqw;
	}
	.batt::after {
		content: '';
		position: absolute;
		right: -1.1cqw;
		top: 32%;
		width: 0.6cqw;
		height: 36%;
		border-radius: 0 1px 1px 0;
		background: color-mix(in srgb, var(--ink) 45%, transparent);
	}
	.batt .lvl {
		display: block;
		width: 80%;
		height: 100%;
		border-radius: 0.6cqw;
		background: var(--ink);
	}

	.lock {
		display: flex;
		flex-direction: column;
		align-items: center;
		margin-top: 1.5cqw;
	}
	.lock svg {
		fill: var(--ink);
		color: var(--ink);
		width: 3.4cqw;
		height: auto;
		margin-bottom: 2.4cqw;
	}
	.day {
		font-size: 5.3cqw;
		font-weight: 600;
		letter-spacing: 0.005em;
		color: color-mix(in srgb, var(--ink) 82%, transparent);
	}
	/* liquid glass numerals: wallpaper behind the digits, shifted and brightened, with a lit rim */
	.clock {
		font-family:
			'Skylight Clock',
			'Skylight Lock',
			-apple-system,
			system-ui,
			sans-serif;
		display: grid;
		width: 100%;
		text-align: center;
		font-size: 30cqw;
		font-weight: 600;
		line-height: 0.95;
		letter-spacing: -0.02em;
		font-variant-numeric: tabular-nums;
		filter: drop-shadow(0 0.5cqw 1.4cqw rgb(0 0 0 / 0.3));
	}
	.clock > span {
		grid-area: 1 / 1;
	}
	.refract {
		color: transparent;
		background-image: var(--wall);
		background-size: 100cqw auto;
		background-position: 1.2cqw calc(var(--cy) * -1 - 2cqw);
		background-clip: text;
		-webkit-background-clip: text;
		filter: brightness(2.6) contrast(0.85) saturate(1.2);
		opacity: 0.92;
	}
	.rim {
		color: rgb(255 255 255 / 0.16);
		-webkit-text-stroke: 0.4cqw rgb(255 255 255 / 0.85);
		mask-image: linear-gradient(
			155deg,
			#000 5%,
			rgb(0 0 0 / 0.25) 45%,
			rgb(0 0 0 / 0.15) 70%,
			rgb(0 0 0 / 0.7) 100%
		);
		filter: drop-shadow(0 0 0.6cqw rgb(255 255 255 / 0.35));
	}
	.rim .sep {
		-webkit-text-stroke-width: 0.25cqw;
	}
	:global(:root[data-theme='light']) .refract,
	:global(:root[data-theme='paper']) .refract {
		filter: brightness(0.45) contrast(1.4);
		opacity: 0.75;
	}
	:global(:root[data-theme='light']) .rim,
	:global(:root[data-theme='paper']) .rim {
		color: rgb(255 255 255 / 0.2);
		-webkit-text-stroke-color: rgb(255 255 255 / 0.95);
		filter: drop-shadow(0 0.15cqw 0.3cqw rgb(0 0 0 / 0.25));
	}
	:global(:root[data-theme='light']) .clock,
	:global(:root[data-theme='paper']) .clock {
		filter: drop-shadow(0 0.4cqw 1cqw rgb(0 0 0 / 0.18));
	}

	/* ios metrics in points, at 402pt across: 1pt = 0.2488cqw */
	.pushes {
		list-style: none;
		margin: auto 0 0;
		padding: 0 2.99cqw;
		display: grid;
		gap: 1.99cqw;
	}
	/* notification: 26pt corners, 14pt padding, frosted platter blurring the wallpaper, fine lit edge */
	.push {
		position: relative;
		display: grid;
		grid-template-columns: auto 1fr;
		align-items: center;
		gap: 2.49cqw;
		padding: 3.48cqw 3.73cqw 3.48cqw 3.48cqw;
		border-radius: 6.47cqw;
		background: var(--glass);
		backdrop-filter: blur(24px) saturate(180%);
		-webkit-backdrop-filter: blur(24px) saturate(180%);
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.12);
	}
	.push::before {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
		padding: 1px;
		background: linear-gradient(
			160deg,
			var(--glass-edge),
			transparent 40%,
			transparent 70%,
			color-mix(in srgb, var(--glass-edge) 50%, transparent)
		);
		mask:
			linear-gradient(#000 0 0) content-box,
			linear-gradient(#000 0 0);
		mask-composite: exclude;
		pointer-events: none;
	}
	/* 38pt app icon, ios corner mask, clear liquid glass: frosted tile, white glyph, lit edges */
	.icon {
		--accent: rgb(255 255 255 / 0.14);
		--accent-text: #ffffff;
		display: grid;
		width: 9.45cqw;
		height: 9.45cqw;
		border-radius: 22.4%;
		overflow: hidden;
		backdrop-filter: blur(10px) saturate(180%) brightness(1.15);
		-webkit-backdrop-filter: blur(10px) saturate(180%) brightness(1.15);
		box-shadow:
			inset 0 0.3cqw 0.4cqw rgb(255 255 255 / 0.45),
			inset 0 -0.3cqw 0.5cqw rgb(255 255 255 / 0.12),
			inset 0 0 0 0.5px rgb(255 255 255 / 0.35);
	}
	:global(:root[data-theme='light']) .icon,
	:global(:root[data-theme='paper']) .icon {
		--accent: rgb(255 255 255 / 0.4);
		--accent-text: #3a3a3c;
	}
	.icon :global(svg) {
		width: 100%;
		height: 100%;
	}
	.txt {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	/* subheadline 15pt: semibold title, regular body, 20pt lines; the time sits right in secondary */
	.top {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 1.99cqw;
		font-size: 3.73cqw;
		line-height: 4.98cqw;
		letter-spacing: -0.006em;
	}
	.top strong {
		font-weight: 600;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.when {
		flex: none;
		font-size: 3.48cqw;
		color: var(--ink-2);
	}
	.body {
		font-size: 3.73cqw;
		line-height: 4.98cqw;
		letter-spacing: -0.006em;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}

	/* 50pt flashlight and camera buttons, inset like the real lock screen */
	.dock {
		display: flex;
		justify-content: space-between;
		padding: 4.98cqw 11.44cqw 0;
	}
	/* liquid glass like the notifications, lit rim brightest top left and bottom right */
	.round {
		position: relative;
		width: 12.44cqw;
		height: 12.44cqw;
		display: grid;
		place-items: center;
		border-radius: 50%;
		background: var(--glass);
		backdrop-filter: blur(24px) saturate(180%) brightness(1.08);
		-webkit-backdrop-filter: blur(24px) saturate(180%) brightness(1.08);
		box-shadow:
			inset 0 0.4cqw 0.6cqw rgb(255 255 255 / 0.22),
			inset 0 -0.3cqw 0.6cqw rgb(255 255 255 / 0.08),
			0 0.5cqw 1.5cqw rgb(0 0 0 / 0.12);
	}
	.round::before {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
		padding: 1px;
		background: linear-gradient(
			135deg,
			var(--glass-edge),
			transparent 35%,
			transparent 65%,
			var(--glass-edge)
		);
		mask:
			linear-gradient(#000 0 0) content-box,
			linear-gradient(#000 0 0);
		mask-composite: exclude;
		pointer-events: none;
	}
	/* glyphs sit at about 40% of the 50pt button, the size ios draws them */
	.round svg {
		fill: var(--ink);
		height: auto;
	}
	.torch {
		width: 2.6cqw;
	}
	.cam {
		width: 5.7cqw;
	}
	/* 134 x 5pt home indicator, 8pt above the bottom edge */
	.home {
		position: relative;
		z-index: 2;
		align-self: center;
		width: 33.33%;
		height: 1.24cqw;
		margin: 5.47cqw 0 1.99cqw;
		border-radius: 999px;
		background: var(--ink);
	}

	.glare {
		position: absolute;
		inset: 0;
		z-index: 3;
		pointer-events: none;
		background: linear-gradient(
			115deg,
			transparent calc(var(--glare) - 30%),
			rgb(255 255 255 / calc(0.16 * var(--gs))) calc(var(--glare) - 6%),
			rgb(255 255 255 / calc(0.04 * var(--gs))) var(--glare),
			transparent calc(var(--glare) + 14%)
		);
		mix-blend-mode: screen;
	}
	/* a veil, not a filter: a filter would cut the pushes' blur off from the wallpaper */
	.dim {
		position: absolute;
		inset: 0;
		z-index: 4;
		pointer-events: none;
		background: rgb(26 26 30);
		opacity: var(--dim);
	}

	.appwin {
		position: absolute;
		inset: 0;
		z-index: 1;
		background: #060607;
		opacity: 0;
		visibility: hidden;
	}
	/* starts under the status bar, where the app's safe area would put it */
	.appwin img {
		position: absolute;
		left: 0;
		top: 12.6cqw;
		width: 100%;
		height: auto;
	}
	.scene::before {
		content: '';
		position: absolute;
		inset: -15% -40%;
		z-index: -1;
		pointer-events: none;
		background:
			radial-gradient(
				35% 30% at calc(20% + var(--sw)) 40%,
				color-mix(in srgb, var(--warm) var(--spill), transparent),
				transparent 70%
			),
			radial-gradient(
				35% 30% at calc(80% + var(--sw)) 55%,
				color-mix(in srgb, var(--cool) var(--spill), transparent),
				transparent 70%
			);
		filter: blur(10px);
	}

	/* contact shadow on the floor under the phone */
	.floor {
		position: absolute;
		left: 14%;
		right: 14%;
		bottom: -6%;
		height: 5%;
		border-radius: 50%;
		background: radial-gradient(closest-side, var(--contact), transparent);
		transform: translateX(var(--fx)) rotate(var(--fr)) scaleX(var(--fw));
		filter: blur(var(--fb));
		opacity: var(--fo);
		z-index: -1;
	}
</style>
