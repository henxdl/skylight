<script lang="ts">
	// a short canvas burst - mount this once, call fire() whenever something's worth celebrating.
	// nothing draws until then, and the loop stops itself once every particle is spent
	import { reducedMotion } from '$lib/motion';

	let canvas = $state<HTMLCanvasElement | null>(null);

	interface Particle {
		x: number;
		y: number;
		vx: number;
		vy: number;
		size: number;
		decay: number; // carried per-particle, each burst below bleeds off speed at its own rate
		tilt: number; // flips the paper over as it falls
		vtilt: number;
		wobble: number; // sideways flutter
		vwobble: number;
		tick: number;
		life: number;
		color: string;
		shape: 0 | 1 | 2; // strip, disc, square
	}

	interface Burst {
		at: number; // ms after fire()
		x: number; // 0..1 of the viewport
		y: number;
		angle: number; // degrees, 90 is straight up
		spread: number;
		power: number; // launch speed
		count: number;
		decay: number; // velocity *= decay every tick, lower bleeds off faster
		scalar: number; // particle size multiplier
	}

	// a fixed, saturated palette instead of app.css's tokens - those are tuned to sit quietly
	// behind text, which read as muddy and washed out for something that's supposed to pop
	const COLORS = [
		'#ff4d6d',
		'#ff8b3d',
		'#ffd23f',
		'#a4e048',
		'#2ed573',
		'#17c3b2',
		'#227c9d',
		'#5b6ee1',
		'#a66cff',
		'#ff6fb0',
		'#ffffff',
		'#ffe066'
	] as const;

	const GRAVITY = 0.28;
	const DRIFT = 2.2; // terminal fall speed once a particle's own launch speed has bled off
	// a cannon from each bottom corner, firing inward (55°/125°) in five overlapping waves that
	// widen and slow as they go, the same shape as the two-sided "side cannons" confetti pattern
	// everyone's seen: a tight fast burst first, then progressively wider and softer ones
	const SIDES = [0, 1]; // x: left corner, right corner
	const WAVES: ReadonlyArray<Omit<Burst, 'x' | 'at'>> = [
		{ y: 0.9, angle: 55, spread: 26, power: 55, count: 200, decay: 0.94, scalar: 1.5 },
		{ y: 0.9, angle: 55, spread: 60, power: 40, count: 160, decay: 0.94, scalar: 1 },
		{ y: 0.9, angle: 55, spread: 100, power: 40, count: 280, decay: 0.91, scalar: 1.2 },
		{ y: 0.9, angle: 55, spread: 120, power: 25, count: 80, decay: 0.92, scalar: 1.8 },
		{ y: 0.9, angle: 55, spread: 120, power: 45, count: 80, decay: 0.94, scalar: 1.5 }
	];
	const BURSTS: readonly Burst[] = WAVES.flatMap((w) =>
		SIDES.map((x) => ({ ...w, x, at: 0, angle: x === 0 ? w.angle : 180 - w.angle }))
	);

	export function fire(): void {
		if (reducedMotion() || !canvas) return;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;

		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		const w = innerWidth;
		const h = innerHeight;
		canvas.width = w * dpr;
		canvas.height = h * dpr;
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

		const particles: Particle[] = [];
		const pending = [...BURSTS];
		const start = performance.now();

		function spawn(b: Burst) {
			for (let i = 0; i < b.count; i++) {
				const a = ((b.angle + (Math.random() - 0.5) * b.spread) * Math.PI) / 180;
				const v = b.power * (0.5 + Math.random() * 0.5);
				particles.push({
					x: b.x * w,
					y: b.y * h,
					vx: Math.cos(a) * v,
					vy: -Math.sin(a) * v,
					size: (6 + Math.random() * 6) * b.scalar,
					decay: b.decay,
					tilt: Math.random() * Math.PI * 2,
					vtilt: 0.08 + Math.random() * 0.12,
					wobble: Math.random() * 10,
					vwobble: 0.05 + Math.random() * 0.08,
					tick: 0,
					life: 150 + Math.random() * 60,
					color: COLORS[Math.floor(Math.random() * COLORS.length)]!,
					shape: Math.floor(Math.random() * 3) as 0 | 1 | 2
				});
			}
		}

		function frame(now: number) {
			const c = ctx!;
			const t = now - start;
			while (pending.length && pending[0]!.at <= t) spawn(pending.shift()!);
			c.clearRect(0, 0, w, h);
			let alive = pending.length > 0;
			for (const p of particles) {
				if (p.tick >= p.life) continue;
				p.tick++;
				p.vx *= p.decay;
				p.vy = p.vy * p.decay + GRAVITY;
				if (p.vy > DRIFT) p.vy = Math.max(DRIFT, p.vy * 0.9);
				p.wobble += p.vwobble;
				p.tilt += p.vtilt;
				p.x += p.vx + Math.cos(p.wobble) * 1.2;
				p.y += p.vy;
				if (p.y > h + 30) {
					p.tick = p.life;
					continue;
				}
				alive = true;
				// fades over the last third of its life
				c.globalAlpha = Math.min(1, (p.life - p.tick) / (p.life / 3));
				c.fillStyle = p.color;
				// squashing one axis by cos(tilt) fakes the paper turning over in 3d
				const flip = Math.cos(p.tilt);
				c.save();
				c.translate(p.x, p.y);
				c.rotate(p.wobble);
				c.scale(1, flip);
				if (p.shape === 1) {
					c.beginPath();
					c.arc(0, 0, p.size / 2, 0, Math.PI * 2);
					c.fill();
				} else if (p.shape === 2) c.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
				else c.fillRect(-p.size / 2, -p.size / 5, p.size * 1.4, p.size / 2.5);
				// a thin lighter stripe down one side, like light catching a fold in real paper -
				// only while this side is actually facing the "camera", same flip that's already
				// squashing the shape, so the gloss turns with it instead of painting through it
				if (flip > 0.2) {
					c.globalAlpha *= flip * 0.5;
					c.fillStyle = '#ffffff';
					if (p.shape === 1) {
						c.beginPath();
						c.arc(-p.size * 0.12, -p.size * 0.12, p.size * 0.18, 0, Math.PI * 2);
						c.fill();
					} else if (p.shape === 2) c.fillRect(-p.size / 2, -p.size / 2, p.size * 0.3, p.size);
					else c.fillRect(-p.size / 2, -p.size / 5, p.size * 0.3, p.size / 2.5);
				}
				c.restore();
			}
			c.globalAlpha = 1;
			if (alive) requestAnimationFrame(frame);
			else c.clearRect(0, 0, w, h);
		}
		requestAnimationFrame(frame);
	}
</script>

<canvas bind:this={canvas} class="confetti" aria-hidden="true"></canvas>

<style>
	.confetti {
		position: fixed;
		inset: 0;
		z-index: 50;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
</style>
