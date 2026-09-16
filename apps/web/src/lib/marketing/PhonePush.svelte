<script lang="ts">
	import Logo from '$lib/marketing/Logo.svelte';
	import { loadMotion } from '$lib/marketing/anim';

	// same title/body shape describeEvent sends, so the mock reads like a real push
	const PUSHES = [
		{ course: 'AP Calculus BC', body: '100 on Unit 2 Exam · Class grade 97.8% → 98.7% (+0.90)', when: 'now' },
		{ course: 'AP Physics 1', body: '96 on Lab report · Class grade 87.4% → 88.2% (+0.80)', when: '4m ago' },
		{ course: 'English III', body: '88 on Essay 2 · Class grade 95.4% → 94.9% (−0.50)', when: '1h ago' }
	];

	// stacked layers behind the face give the body real thickness once it turns
	const SLABS = Array.from({ length: 8 }, (_, i) => i + 1);

	let phone: HTMLElement;

	$effect(() => {
		let dead = false;
		let undo = () => {};

		void loadMotion().then((m) => {
			if (dead || !m) return;
			const { gsap } = m;
			const q = gsap.utils.selector(phone);
			const ctx = gsap.context(() => {
				// turns in from a three-quarter view while scrolling, the glare slides across the glass with it
				gsap.fromTo(
					phone,
					{ rotationY: -38, rotationX: 14, rotationZ: -7, y: 90, scale: 0.86, '--glare': '-60%', '--rim': '0' },
					{
						rotationY: 0,
						rotationX: 0,
						rotationZ: 0,
						y: 0,
						scale: 1,
						'--glare': '120%',
						'--rim': '1',
						ease: 'none',
						scrollTrigger: { trigger: phone, start: 'top bottom', end: 'center 55%', scrub: 0.8 }
					}
				);
				gsap.from(q('.push'), {
					y: 26,
					scale: 0.94,
					opacity: 0,
					duration: 0.7,
					ease: 'back.out(1.4)',
					stagger: 0.18,
					scrollTrigger: { trigger: phone, start: 'top 45%', once: true }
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
	<div class="phone" bind:this={phone} role="img" aria-label="A phone lock screen showing three Skylight notifications. The first reads 'AP Calculus BC: 100 on Unit 2 Exam, class grade 97.8% to 98.7%, up 0.90'">
		{#each SLABS as n (n)}
			<span class="slab" style:--z="{-n * 1.4}px" aria-hidden="true"></span>
		{/each}
		<span class="btn act" aria-hidden="true"></span>
		<span class="btn vup" aria-hidden="true"></span>
		<span class="btn vdn" aria-hidden="true"></span>
		<span class="btn pwr" aria-hidden="true"></span>
		<span class="btn cam" aria-hidden="true"></span>

		<div class="frame">
			<div class="screen">
				<div class="wall" aria-hidden="true"></div>
				<div class="island" aria-hidden="true"><span class="lens"></span></div>

				<div class="status" aria-hidden="true">
					<span class="st-time">9:41</span>
					<span class="st-icons">
						<svg viewBox="0 0 18 12" width="17" height="11"><rect x="0" y="8" width="3" height="4" rx="1" /><rect x="5" y="5.5" width="3" height="6.5" rx="1" /><rect x="10" y="3" width="3" height="9" rx="1" /><rect x="15" y="0" width="3" height="12" rx="1" /></svg>
						<svg viewBox="0 0 16 12" width="15" height="11"><path d="M8 2.2c2.4 0 4.6.9 6.2 2.5l1.2-1.2A10.5 10.5 0 0 0 8 .5 10.5 10.5 0 0 0 .6 3.5l1.2 1.2A8.8 8.8 0 0 1 8 2.2Zm0 3.4c1.5 0 2.9.6 3.9 1.6l1.2-1.2A7.2 7.2 0 0 0 8 3.9a7.2 7.2 0 0 0-5.1 2.1l1.2 1.2c1-1 2.4-1.6 3.9-1.6Zm0 3.4c.6 0 1.2.2 1.6.7L8 11.5 6.4 9.7c.4-.5 1-.7 1.6-.7Z" /></svg>
						<span class="batt"><span class="lvl"></span></span>
					</span>
				</div>

				<div class="lock" aria-hidden="true">
					<svg viewBox="0 0 12 16" width="11" height="15"><path d="M3 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="1.6" /><rect x="0.5" y="7" width="11" height="8.5" rx="2" /></svg>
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
					<span class="round">
						<svg viewBox="0 0 12 20" width="10" height="17"><path d="M2 0h8v4l-2 3v12H4V7L2 4Z" /></svg>
					</span>
					<span class="round">
						<svg viewBox="0 0 20 16" width="18" height="14"><path d="M7 0h6l1.5 2H18a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h3.5Zm3 4.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z" /></svg>
					</span>
				</div>
				<span class="home" aria-hidden="true"></span>

				<!-- glass reflection, moves with --glare as the phone turns -->
				<span class="glare" aria-hidden="true"></span>
			</div>
		</div>
	</div>
	<span class="floor" aria-hidden="true"></span>
</div>

<style>
	/* fixed colours, not theme tokens: a black phone and its wallpaper look the same on the light theme */
	.scene {
		--ti-0: #0b0b0d;
		--ti-1: #1c1c20;
		--ti-2: #46464d;
		--ti-3: #8a8a93;
		--ink: #f5f5f7;
		position: relative;
		width: min(320px, 100%);
		perspective: 1400px;
	}
	.phone {
		--glare: 120%;
		--rim: 1;
		position: relative;
		aspect-ratio: 71.5 / 150;
		border-radius: 17.5% / 8.3%;
		transform-style: preserve-3d;
		will-change: transform;
		container-type: inline-size;
	}

	/* each slab is the titanium band one step further back */
	.slab {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		background: linear-gradient(90deg, var(--ti-2), var(--ti-1) 20%, var(--ti-0) 50%, var(--ti-1) 80%, var(--ti-2));
		transform: translateZ(var(--z));
	}
	.slab:last-of-type {
		box-shadow:
			0 40px 80px rgb(0 0 0 / 0.55),
			0 12px 24px rgb(0 0 0 / 0.35);
	}

	.btn {
		position: absolute;
		width: 1.6%;
		border-radius: 2px;
		background: linear-gradient(90deg, var(--ti-1), var(--ti-3) 55%, var(--ti-2));
		box-shadow: 0 0 0 0.5px rgb(255 255 255 / 0.1);
		transform: translateZ(-5px);
	}
	.btn.act { left: -1.1%; top: 17%; height: 5%; }
	.btn.vup { left: -1.1%; top: 25.5%; height: 9%; }
	.btn.vdn { left: -1.1%; top: 36%; height: 9%; }
	.btn.pwr { right: -1.1%; top: 27%; height: 13%; }
	.btn.cam { right: -1.1%; top: 58%; height: 8%; background: linear-gradient(90deg, var(--ti-1), var(--ti-2)); }

	/* brushed titanium band with a rim light that brightens as the phone squares up */
	.frame {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		padding: 1.6%;
		background:
			linear-gradient(135deg, rgb(255 255 255 / calc(0.32 * var(--rim))), transparent 22%, transparent 78%, rgb(255 255 255 / calc(0.18 * var(--rim)))),
			linear-gradient(90deg, var(--ti-2), var(--ti-1) 12%, var(--ti-0) 50%, var(--ti-1) 88%, var(--ti-2));
		box-shadow:
			0 0 0 1px rgb(255 255 255 / 0.16),
			inset 0 1px 0 rgb(255 255 255 / 0.35),
			inset 0 0 0 1px rgb(255 255 255 / 0.12),
			inset 0 0 0 2.5px rgb(0 0 0 / 0.7);
	}
	/* the black glass border around the panel */
	.screen {
		position: relative;
		height: 100%;
		border-radius: 15.5% / 7.4%;
		padding: 0;
		overflow: hidden;
		background: #000;
		box-shadow: 0 0 0 3.2cqw #000;
		display: flex;
		flex-direction: column;
		color: var(--ink);
		font-feature-settings: 'tnum' 0;
		isolation: isolate;
	}
	.wall {
		position: absolute;
		inset: 0;
		z-index: -1;
		background:
			radial-gradient(70% 45% at 20% 18%, #2e4fd4 0%, transparent 70%),
			radial-gradient(60% 40% at 90% 38%, #8a2bd8 0%, transparent 70%),
			radial-gradient(80% 50% at 30% 78%, #0f8a6a 0%, transparent 70%),
			radial-gradient(70% 45% at 85% 95%, #1b2a6e 0%, transparent 70%),
			#05060c;
		filter: saturate(1.15);
	}
	/* notifications get a darker floor so the white text holds up, like the real lock screen dims */
	.wall::after {
		content: '';
		position: absolute;
		inset: 0;
		background: linear-gradient(transparent 35%, rgb(0 0 0 / 0.45));
	}

	.island {
		position: absolute;
		top: 2.6cqw;
		left: 50%;
		width: 33%;
		height: 9.6cqw;
		transform: translateX(-50%);
		border-radius: 999px;
		background: #000;
		z-index: 2;
	}
	.lens {
		position: absolute;
		right: 9%;
		top: 50%;
		width: 3.4cqw;
		height: 3.4cqw;
		transform: translateY(-50%);
		border-radius: 50%;
		background: radial-gradient(circle at 35% 35%, #2a3550, #07080c 60%);
		box-shadow: inset 0 0 0 0.5px rgb(255 255 255 / 0.08);
	}

	.status {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 4.2cqw 7.5cqw 0 9.5cqw;
		height: 12cqw;
		font-size: 4.6cqw;
		font-weight: 600;
		letter-spacing: -0.01em;
	}
	.st-icons {
		display: flex;
		align-items: center;
		gap: 1.6cqw;
	}
	.st-icons svg {
		fill: var(--ink);
		width: 5.4cqw;
		height: auto;
	}
	.batt {
		position: relative;
		width: 7.6cqw;
		height: 3.6cqw;
		border-radius: 1.1cqw;
		border: 1px solid rgb(255 255 255 / 0.45);
		padding: 0.5cqw;
	}
	.batt::after {
		content: '';
		position: absolute;
		right: -1.2cqw;
		top: 30%;
		width: 0.7cqw;
		height: 40%;
		border-radius: 0 1px 1px 0;
		background: rgb(255 255 255 / 0.45);
	}
	.batt .lvl {
		display: block;
		width: 78%;
		height: 100%;
		border-radius: 0.6cqw;
		background: var(--ink);
	}

	.lock {
		display: flex;
		flex-direction: column;
		align-items: center;
		margin-top: 3cqw;
		text-shadow: 0 1px 12px rgb(0 0 0 / 0.25);
	}
	.lock svg {
		fill: var(--ink);
		color: var(--ink);
		width: 3.6cqw;
		height: auto;
		margin-bottom: 2cqw;
	}
	.day {
		font-size: 5.2cqw;
		font-weight: 600;
		opacity: 0.85;
	}
	.clock {
		font-size: 27cqw;
		font-weight: 700;
		line-height: 1;
		letter-spacing: -0.035em;
		margin-top: -0.5cqw;
		/* the lock screen clock is translucent, the wallpaper shows through a little */
		color: rgb(255 255 255 / 0.88);
		mix-blend-mode: plus-lighter;
	}

	.pushes {
		list-style: none;
		margin: auto 0 0;
		padding: 0 2.6cqw;
		display: grid;
		gap: 2.2cqw;
	}
	/* frosted material: dark tint, heavy blur, boosted saturation pulls the wallpaper colour through */
	.push {
		display: grid;
		grid-template-columns: auto 1fr;
		align-items: center;
		gap: 3cqw;
		padding: 3.2cqw 3.8cqw 3.4cqw 3.2cqw;
		border-radius: 7.6cqw;
		background: rgb(38 38 44 / 0.5);
		backdrop-filter: blur(22px) saturate(180%);
		-webkit-backdrop-filter: blur(22px) saturate(180%);
		box-shadow:
			inset 0 0.5px 0 rgb(255 255 255 / 0.18),
			0 6px 18px rgb(0 0 0 / 0.18);
	}
	/* the installed app icon is the light one, it doesn't follow the site theme */
	.icon {
		--accent: #ececee;
		--accent-text: #0a0a0c;
		display: grid;
		width: 11.6cqw;
		height: 11.6cqw;
		border-radius: 26%;
		overflow: hidden;
		box-shadow: 0 0 0 0.5px rgb(255 255 255 / 0.12);
	}
	.icon :global(svg) {
		width: 100%;
		height: 100%;
	}
	.txt {
		display: flex;
		flex-direction: column;
		min-width: 0;
		gap: 0.3cqw;
	}
	.top {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 2cqw;
		font-size: 4.3cqw;
		line-height: 1.2;
	}
	.top strong {
		font-weight: 600;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.when {
		flex: none;
		font-size: 3.8cqw;
		color: rgb(255 255 255 / 0.55);
	}
	.body {
		font-size: 4.1cqw;
		line-height: 1.25;
		color: rgb(255 255 255 / 0.92);
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}

	.dock {
		display: flex;
		justify-content: space-between;
		padding: 5cqw 12cqw 0;
	}
	.round {
		width: 15cqw;
		height: 15cqw;
		display: grid;
		place-items: center;
		border-radius: 50%;
		background: rgb(30 30 36 / 0.45);
		backdrop-filter: blur(16px) saturate(160%);
		-webkit-backdrop-filter: blur(16px) saturate(160%);
		box-shadow: inset 0 0.5px 0 rgb(255 255 255 / 0.15);
	}
	.round svg {
		fill: var(--ink);
		width: 5.4cqw;
		height: auto;
	}
	.home {
		align-self: center;
		width: 36%;
		height: 1.6cqw;
		margin: 4.4cqw 0 2.6cqw;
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
			rgb(255 255 255 / 0.13) calc(var(--glare) - 6%),
			rgb(255 255 255 / 0.03) var(--glare),
			transparent calc(var(--glare) + 14%)
		);
		mix-blend-mode: screen;
	}

	/* contact shadow on the floor under the phone */
	.floor {
		position: absolute;
		left: 12%;
		right: 12%;
		bottom: -7%;
		height: 6%;
		border-radius: 50%;
		background: radial-gradient(closest-side, rgb(0 0 0 / 0.5), transparent);
		filter: blur(8px);
		z-index: -1;
	}
</style>
