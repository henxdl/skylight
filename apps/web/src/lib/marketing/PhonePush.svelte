<script lang="ts">
	import Logo from '$lib/marketing/Logo.svelte';
	import { loadMotion } from '$lib/marketing/anim';

	// same title/body shape describeEvent sends, so the mock reads like a real push
	const PUSHES = [
		{ course: 'AP Calculus BC', body: '100 on Unit 2 Exam · Class grade 97.8% → 98.7% (+0.90)', when: 'now' },
		{ course: 'AP Physics 1', body: '96 on Lab report · Class grade 87.4% → 88.2% (+0.80)', when: '4m ago' },
		{ course: 'English III', body: '88 on Essay 2 · Class grade 95.4% → 94.9% (−0.50)', when: '1h ago' }
	];

	// stacked layers between the faces give the body real thickness mid-turn
	const SLABS = Array.from({ length: 10 }, (_, i) => i + 1);
	const DEPTH = 11;

	// wallpaper pills: a flat run from one edge into a half-circle cap, alternating sides down the screen
	const WALL = Array.from({ length: 6 }, (_, i) => {
		const y = i * 470 - 180;
		const left = i % 2 === 1;
		const cx = left ? 560 : 646;
		const cy = y + 300;
		const sweep = left ? 1 : 0;
		const edge = left ? -20 : 1226;
		return {
			i,
			cx,
			cy,
			flat: `M${edge} ${y} H${cx} V${y + 600} H${edge} Z`,
			cap: `M${cx} ${y} A300 300 0 0 ${sweep} ${cx} ${y + 600} Z`,
			arc: `M${cx} ${y} A300 300 0 0 ${sweep} ${cx} ${y + 600}`
		};
	});

	// css-style cubic-bezier for gsap, x solved by bisection
	function bezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
		const at = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
		return (t) => {
			let lo = 0;
			let hi = 1;
			for (let n = 0; n < 24; n++) (at(x1, x2, (lo + hi) / 2) < t ? (lo = (lo + hi) / 2) : (hi = (lo + hi) / 2));
			return at(y1, y2, (lo + hi) / 2);
		};
	}

	let phone: HTMLElement;

	$effect(() => {
		let dead = false;
		let undo = () => {};

		void loadMotion().then((m) => {
			if (dead || !m) return;
			const { gsap } = m;
			const q = gsap.utils.selector(phone);
			const ctx = gsap.context(() => {
				// starts showing the back, lingers there, then swings round to the lock screen
				gsap.fromTo(
					phone,
					{ rotationY: -180, rotationX: 10, rotationZ: 8, y: 120, scale: 0.86, '--glare': '-60%' },
					{
						rotationY: 0,
						rotationX: 0,
						rotationZ: 0,
						y: 0,
						scale: 1,
						'--glare': '130%',
						ease: bezier(0.55, 0, 0.15, 1),
						scrollTrigger: { trigger: phone, start: 'top bottom', end: 'center 52%', scrub: 0.9 }
					}
				);
				gsap.from(q('.push'), {
					y: 30,
					scale: 0.92,
					opacity: 0,
					duration: 0.8,
					ease: 'back.out(1.5)',
					stagger: 0.16,
					scrollTrigger: { trigger: phone, start: 'top 35%', once: true }
				});
			}, phone);
			undo = () => ctx.revert();
		});

		return () => {
			dead = true;
			undo();
		};
	});
</script>

<div class="scene">
	<div class="phone" bind:this={phone} style:--depth="{DEPTH}px" role="img" aria-label="An iPhone lock screen showing three Skylight notifications. The first reads 'AP Calculus BC: 100 on Unit 2 Exam, class grade 97.8% to 98.7%, up 0.90'">
		{#each SLABS as n (n)}
			<span class="slab" style:--z="{(-n * DEPTH) / (SLABS.length + 1)}px" aria-hidden="true"></span>
		{/each}

		<div class="face back" aria-hidden="true">
			<img class="rim dk" src="/marketing/iphone-18-pro-black.webp" alt="" />
			<img class="rim lt" src="/marketing/iphone-18-pro-silver.webp" alt="" />
			<div class="glass">
				<div class="plateau">
					<span class="lens l1"></span>
					<span class="lens l2"></span>
					<span class="lens l3"></span>
					<span class="flash"></span>
					<span class="mic"></span>
					<span class="lidar"></span>
				</div>
				<div class="panel"></div>
			</div>
		</div>

		<div class="face front">
			<div class="screen">
				<svg class="wall" viewBox="0 0 1206 2622" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
					<defs>
						<filter id="pp-lift" x="-20%" y="-20%" width="140%" height="140%">
							<feDropShadow dx="0" dy="26" stdDeviation="30" flood-color="#000" flood-opacity="0.6" />
						</filter>
						<filter id="pp-glow" x="-10%" y="-10%" width="120%" height="120%">
							<feGaussianBlur stdDeviation="9" />
						</filter>
						{#each WALL as w (w.i)}
							<!-- lit from the curved edge inward, so each pill reads as a rounded fold catching light -->
							<radialGradient id="pp-g{w.i}" gradientUnits="userSpaceOnUse" cx={w.cx} cy={w.cy} r="300">
								<stop class="g0" offset="0" />
								<stop class="g1" offset="0.72" />
								<stop class="g2" offset="0.94" />
								<stop class="g3" offset="1" />
							</radialGradient>
						{/each}
						<!-- same falloff as the caps measured vertically, so the run and its cap meet without a seam -->
						<linearGradient id="pp-flat" x1="0" x2="0" y1="0" y2="1">
							<stop class="g3" offset="0" />
							<stop class="g2" offset="0.03" />
							<stop class="g1" offset="0.14" />
							<stop class="g0" offset="0.5" />
							<stop class="g1" offset="0.86" />
							<stop class="g2" offset="0.97" />
							<stop class="g3" offset="1" />
						</linearGradient>
					</defs>
					<rect class="wbase" width="1206" height="2622" />
					<!-- interlocking pills like the stock wallpaper: half-pills from alternating sides, overlapping -->
					{#each WALL as w (w.i)}
						<g filter="url(#pp-lift)">
							<path fill="url(#pp-flat)" d={w.flat} />
							<path fill="url(#pp-g{w.i})" d={w.cap} />
						</g>
						<path class="rimlight" filter="url(#pp-glow)" d={w.arc} />
						<path class="rimline" d={w.arc} />
					{/each}
				</svg>

				<div class="status" aria-hidden="true">
					<span class="st-time">9:41</span>
					<span class="st-icons">
						<svg viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1" /><rect x="5" y="5.5" width="3" height="6.5" rx="1" /><rect x="10" y="3" width="3" height="9" rx="1" /><rect x="15" y="0" width="3" height="12" rx="1" /></svg>
						<svg viewBox="0 0 16 12"><path d="M8 2.2c2.4 0 4.6.9 6.2 2.5l1.2-1.2A10.5 10.5 0 0 0 8 .5 10.5 10.5 0 0 0 .6 3.5l1.2 1.2A8.8 8.8 0 0 1 8 2.2Zm0 3.4c1.5 0 2.9.6 3.9 1.6l1.2-1.2A7.2 7.2 0 0 0 8 3.9a7.2 7.2 0 0 0-5.1 2.1l1.2 1.2c1-1 2.4-1.6 3.9-1.6Zm0 3.4c.6 0 1.2.2 1.6.7L8 11.5 6.4 9.7c.4-.5 1-.7 1.6-.7Z" /></svg>
						<span class="batt"><span class="lvl"></span></span>
					</span>
				</div>

				<div class="lock" aria-hidden="true">
					<svg viewBox="0 0 12 16"><path d="M3 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="1.6" /><rect x="0.5" y="7" width="11" height="8.5" rx="2" /></svg>
					<span class="day">Thursday, September 18</span>
					<span class="clock">9:41</span>
				</div>

				<ul class="pushes">
					{#each PUSHES as p (p.course)}
						<li class="push">
							<span class="icon"><Logo size={34} /></span>
							<span class="txt">
								<span class="top"><strong>{p.course}</strong><span class="when">{p.when}</span></span>
								<span class="body">{p.body}</span>
							</span>
						</li>
					{/each}
				</ul>

				<div class="dock" aria-hidden="true">
					<span class="round"><svg viewBox="0 0 12 20"><path d="M1.5 0h9v3.5L8 7.2V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7.2L1.5 3.5Z" /></svg></span>
					<span class="round"><svg viewBox="0 0 20 16"><path d="M7 0h6l1.5 2H18a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h3.5Zm3 4.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z" /></svg></span>
				</div>
				<span class="home" aria-hidden="true"></span>
			</div>

			<!-- apple's own bezel png (design resources), screen opening and island line up with .screen -->
			<img class="bezel dk" src="/marketing/iphone-18-pro-black.webp" alt="" />
			<img class="bezel lt" src="/marketing/iphone-18-pro-silver.webp" alt="" />
			<span class="glare" aria-hidden="true"></span>
		</div>
	</div>
	<span class="floor" aria-hidden="true"></span>
</div>

<style>
	/* fixed colours, not theme tokens: the phone is a real product finish, black on dark themes and
	   silver on light ones, matching the bezel image that's showing */
	.scene {
		--body: #1a1a1d;
		--body-2: #0d0d0f;
		--plate-0: #2a2a2e;
		--plate-1: #141416;
		--ring-0: #4a4a50;
		--ring-1: #101012;
		--wb: #030304;
		--g0: #121216;
		--g1: #1d1d22;
		--g2: #383840;
		--g3: #80808b;
		--rimc: rgb(235 235 245 / 0.55);
		--ink: #ffffff;
		--ink-2: rgb(255 255 255 / 0.6);
		--glass: rgb(255 255 255 / 0.17);
		--glass-2: rgb(255 255 255 / 0.08);
		position: relative;
		width: min(310px, 100%);
		perspective: 1600px;
	}
	:global(:root[data-theme='light']) .scene,
	:global(:root[data-theme='paper']) .scene {
		--body: #e6e6e8;
		--body-2: #c9c9cd;
		--plate-0: #f4f4f6;
		--plate-1: #d4d4d8;
		--ring-0: #f2f2f4;
		--ring-1: #a9a9ae;
		--wb: #d9d9de;
		--g0: #f4f4f6;
		--g1: #e6e6ea;
		--g2: #cfcfd5;
		--g3: #ffffff;
		--rimc: rgb(255 255 255 / 0.95);
		--glass: rgb(255 255 255 / 0.32);
		--glass-2: rgb(255 255 255 / 0.12);
		--ink: #000000;
		--ink-2: rgb(0 0 0 / 0.5);
	}
	.lt { display: none; }
	:global(:root[data-theme='light']) .lt,
	:global(:root[data-theme='paper']) .lt {
		display: block;
	}
	:global(:root[data-theme='light']) .dk,
	:global(:root[data-theme='paper']) .dk {
		display: none;
	}

	/* the png is 1350x2760, everything below is placed in its pixel grid as percentages */
	.phone {
		--glare: 130%;
		position: relative;
		aspect-ratio: 1350 / 2760;
		transform-style: preserve-3d;
		will-change: transform;
	}
	.face {
		position: absolute;
		inset: 0;
		backface-visibility: hidden;
		-webkit-backface-visibility: hidden;
	}
	.face.back { transform: rotateY(180deg) translateZ(var(--depth)); }
	.bezel,
	.rim {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
		user-select: none;
	}
	/* mirrored so the buttons sit on the right sides seen from behind */
	.rim { transform: scaleX(-1); }

	/* body outline in the png: x 24..1326, y 21..2738, corners ~240px */
	.slab {
		position: absolute;
		left: 1.78%;
		right: 1.78%;
		top: 0.76%;
		bottom: 0.8%;
		border-radius: 18.4% / 8.8%;
		background: linear-gradient(90deg, var(--ring-0), var(--ring-1) 18%, var(--body-2) 50%, var(--ring-1) 82%, var(--ring-0));
		transform: translateZ(var(--z));
	}
	.slab:last-of-type {
		box-shadow:
			0 50px 90px rgb(0 0 0 / 0.5),
			0 14px 28px rgb(0 0 0 / 0.3);
	}

	.glass {
		position: absolute;
		left: 3.2%;
		right: 3.2%;
		top: 1.6%;
		bottom: 1.6%;
		border-radius: 16.6% / 7.9%;
		background:
			radial-gradient(120% 60% at 30% 20%, rgb(255 255 255 / 0.06), transparent 60%),
			linear-gradient(160deg, var(--body), var(--body-2));
		container-type: inline-size;
		overflow: hidden;
	}
	/* the full-width camera plateau, raised with its own highlight and shadow */
	.plateau {
		position: absolute;
		left: 4%;
		right: 4%;
		top: 2%;
		height: 58cqw;
		border-radius: 15cqw;
		background: linear-gradient(150deg, var(--plate-0), var(--plate-1));
		box-shadow:
			inset 0 1px 1px rgb(255 255 255 / 0.18),
			inset 0 -2px 4px rgb(0 0 0 / 0.35),
			0 8px 18px rgb(0 0 0 / 0.4);
	}
	.lens {
		position: absolute;
		width: 24cqw;
		height: 24cqw;
		border-radius: 50%;
		transform: translate(-50%, -50%);
		background:
			radial-gradient(circle at 40% 35%, rgb(120 140 255 / 0.5) 0 4%, transparent 9%),
			radial-gradient(circle at 60% 62%, rgb(170 90 255 / 0.25) 0 6%, transparent 14%),
			radial-gradient(circle, #020205 0 28%, #0b0d16 34%, #05060a 52%, #1a1a20 56%, #050507 62%),
			#000;
		box-shadow:
			0 0 0 2.2cqw var(--ring-1),
			0 0 0 2.8cqw var(--ring-0),
			0 4px 10px 2.8cqw rgb(0 0 0 / 0.35);
	}
	.l1 { left: 18%; top: 25%; }
	.l2 { left: 18%; top: 75%; }
	.l3 { left: 45%; top: 50%; }
	.flash {
		position: absolute;
		left: 83%;
		top: 23%;
		width: 9cqw;
		height: 9cqw;
		border-radius: 50%;
		transform: translate(-50%, -50%);
		background: radial-gradient(circle, #fff7e6 0 30%, #d9cfb8 60%, #8a8578);
		box-shadow: 0 0 0 0.8cqw var(--ring-1);
	}
	.mic {
		position: absolute;
		left: 83%;
		top: 49%;
		width: 1.6cqw;
		height: 1.6cqw;
		border-radius: 50%;
		background: #000;
	}
	.lidar {
		position: absolute;
		left: 83%;
		top: 75%;
		width: 9.5cqw;
		height: 9.5cqw;
		border-radius: 50%;
		transform: translate(-50%, -50%);
		background: radial-gradient(circle at 40% 40%, #26262c, #000 70%);
	}
	/* the glass panel below the plateau has a slightly different finish */
	.panel {
		position: absolute;
		left: 4%;
		right: 4%;
		top: calc(2% + 62cqw);
		bottom: 2%;
		border-radius: 13cqw;
		background: linear-gradient(170deg, rgb(255 255 255 / 0.05), rgb(0 0 0 / 0.08));
		box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.04);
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
		font-family: -apple-system, 'SF Pro Display', 'SF Pro Text', BlinkMacSystemFont, system-ui, 'Segoe UI', sans-serif;
		-webkit-font-smoothing: antialiased;
		isolation: isolate;
	}
	.wall {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		z-index: -1;
	}
	.wbase { fill: var(--wb); }
	.g0 { stop-color: var(--g0); }
	.g1 { stop-color: var(--g1); }
	.g2 { stop-color: var(--g2); }
	.g3 { stop-color: var(--g3); }
	.rimlight { fill: none; stroke: var(--rimc); stroke-width: 14; opacity: 0.5; }
	.rimline { fill: none; stroke: var(--rimc); stroke-width: 2.5; }

	/* island sits at y 42..152 of the screen, the status bar is centred on it */
	.status {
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
	/* glass numerals: a bright top edge fading into a translucent body, like the liquid glass clock */
	.clock {
		font-size: 30cqw;
		font-weight: 600;
		line-height: 0.95;
		letter-spacing: -0.02em;
		font-variant-numeric: tabular-nums;
		background: linear-gradient(180deg, rgb(255 255 255 / 0.98), rgb(255 255 255 / 0.72) 55%, rgb(255 255 255 / 0.86));
		background-clip: text;
		-webkit-background-clip: text;
		color: transparent;
		filter: drop-shadow(0 1px 0 rgb(255 255 255 / 0.25)) drop-shadow(0 6px 18px rgb(0 0 0 / 0.28));
	}
	:global(:root[data-theme='light']) .clock,
	:global(:root[data-theme='paper']) .clock {
		background-image: linear-gradient(180deg, rgb(0 0 0 / 0.86), rgb(0 0 0 / 0.62) 55%, rgb(0 0 0 / 0.78));
		filter: drop-shadow(0 1px 0 rgb(255 255 255 / 0.7)) drop-shadow(0 4px 14px rgb(0 0 0 / 0.12));
	}

	.pushes {
		list-style: none;
		margin: auto 0 0;
		padding: 0 2.4cqw;
		display: grid;
		gap: 2cqw;
	}
	/* liquid glass: barely tinted, heavy blur and saturation, a lit rim that's brighter top-left and
	   bottom-right where the light catches the curved edge */
	.push {
		position: relative;
		display: grid;
		grid-template-columns: auto 1fr;
		align-items: center;
		gap: 3cqw;
		padding: 3.4cqw 4cqw 3.6cqw 3.4cqw;
		border-radius: 8.4cqw;
		background: linear-gradient(180deg, var(--glass), var(--glass-2));
		backdrop-filter: blur(7px) saturate(200%) brightness(1.3);
		-webkit-backdrop-filter: blur(7px) saturate(200%) brightness(1.3);
		box-shadow:
			inset 0 1px 1px rgb(255 255 255 / 0.35),
			inset 0 -1px 1px rgb(255 255 255 / 0.1),
			0 10px 26px rgb(0 0 0 / 0.22);
	}
	.push::before {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
		padding: 1px;
		background: linear-gradient(
			135deg,
			rgb(255 255 255 / 0.7),
			rgb(255 255 255 / 0.08) 30%,
			rgb(255 255 255 / 0.02) 60%,
			rgb(255 255 255 / 0.45)
		);
		mask:
			linear-gradient(#000 0 0) content-box,
			linear-gradient(#000 0 0);
		mask-composite: exclude;
		pointer-events: none;
	}
	/* a soft caustic along the top, the refraction you see at the edge of real glass */
	.push::after {
		content: '';
		position: absolute;
		left: 8%;
		right: 8%;
		top: 0;
		height: 40%;
		border-radius: inherit;
		background: radial-gradient(60% 100% at 50% 0%, rgb(255 255 255 / 0.12), transparent);
		pointer-events: none;
	}
	/* the installed app icon is the light one, it doesn't follow the site theme */
	.icon {
		--accent: #ececee;
		--accent-text: #0a0a0c;
		display: grid;
		width: 11.4cqw;
		height: 11.4cqw;
		border-radius: 26%;
		overflow: hidden;
		box-shadow: 0 0 0 0.5px rgb(0 0 0 / 0.12);
	}
	.icon :global(svg) {
		width: 100%;
		height: 100%;
	}
	.txt {
		display: flex;
		flex-direction: column;
		min-width: 0;
		gap: 0.2cqw;
	}
	.top {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 2cqw;
		font-size: 4.2cqw;
		line-height: 1.22;
	}
	.top strong {
		font-weight: 600;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.when {
		flex: none;
		font-size: 3.7cqw;
		color: var(--ink-2);
	}
	.body {
		font-size: 4.1cqw;
		line-height: 1.24;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	:global(:root[data-theme='light']) .push,
	:global(:root[data-theme='paper']) .push {
		box-shadow:
			inset 0 1px 1px rgb(255 255 255 / 0.8),
			0 10px 26px rgb(0 0 0 / 0.1);
	}

	.dock {
		display: flex;
		justify-content: space-between;
		padding: 5.5cqw 11cqw 0;
	}
	.round {
		width: 14.5cqw;
		height: 14.5cqw;
		display: grid;
		place-items: center;
		border-radius: 50%;
		background: linear-gradient(180deg, var(--glass), var(--glass-2));
		backdrop-filter: blur(9px) saturate(180%);
		-webkit-backdrop-filter: blur(9px) saturate(180%);
		box-shadow:
			inset 0 1px 1px rgb(255 255 255 / 0.35),
			inset 0 -1px 1px rgb(255 255 255 / 0.08);
	}
	.round svg {
		fill: var(--ink);
		width: 5cqw;
		height: auto;
	}
	.home {
		align-self: center;
		width: 37%;
		height: 1.5cqw;
		margin: 4.6cqw 0 2.4cqw;
		border-radius: 999px;
		background: var(--ink);
	}

	.glare {
		position: absolute;
		left: 5.333%;
		top: 2.5%;
		width: 89.333%;
		height: 95%;
		border-radius: 15.8% / 7.3%;
		pointer-events: none;
		background: linear-gradient(
			115deg,
			transparent calc(var(--glare) - 30%),
			rgb(255 255 255 / 0.14) calc(var(--glare) - 6%),
			rgb(255 255 255 / 0.03) var(--glare),
			transparent calc(var(--glare) + 14%)
		);
		mix-blend-mode: screen;
	}

	/* contact shadow on the floor under the phone */
	.floor {
		position: absolute;
		left: 14%;
		right: 14%;
		bottom: -6%;
		height: 5%;
		border-radius: 50%;
		background: radial-gradient(closest-side, rgb(0 0 0 / 0.45), transparent);
		filter: blur(8px);
		z-index: -1;
	}
</style>
