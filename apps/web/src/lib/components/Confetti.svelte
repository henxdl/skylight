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
		power: number;
		count: number;
	}

	const GRAVITY = 0.28;
	const DECAY = 0.91; // velocity bleeds off fast so the burst blooms then hangs, then drifts down
	const DRIFT = 2.2; // terminal fall speed once the launch has died
	// two cannons from the bottom corners, then a pop from the middle
	const BURSTS: readonly Burst[] = [
		{ at: 0, x: 0.1, y: 1, angle: 62, spread: 55, power: 38, count: 70 },
		{ at: 0, x: 0.9, y: 1, angle: 118, spread: 55, power: 38, count: 70 },
		{ at: 260, x: 0.5, y: 0.65, angle: 90, spread: 100, power: 30, count: 80 }
	];

	export function fire(): void {
		if (reducedMotion() || !canvas) return;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;

		// resolved once per burst, not per particle - these are plain strings from app.css's
		// tokens, canvas fillStyle can't take a literal var(...) reference
		const style = getComputedStyle(document.documentElement);
		const colors = ['--accent', '--good', '--warn', '--bad']
			.map((v) => style.getPropertyValue(v).trim())
			.filter(Boolean);
		if (!colors.length) return;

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
					size: 6 + Math.random() * 6,
					tilt: Math.random() * Math.PI * 2,
					vtilt: 0.08 + Math.random() * 0.12,
					wobble: Math.random() * 10,
					vwobble: 0.05 + Math.random() * 0.08,
					tick: 0,
					life: 150 + Math.random() * 60,
					color: colors[Math.floor(Math.random() * colors.length)]!,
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
				p.vx *= DECAY;
				p.vy = p.vy * DECAY + GRAVITY;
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
