<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	// short canvas burst, mount once and call fire(), the loop stops when every particle is spent
	// motion is ported from tsParticles' confetti bundle (speed/decay/gravity, wobble, roll, tilt, fade)
	import { reducedMotion } from '$lib/motion';

	let canvas = $state<HTMLCanvasElement | null>(null);

	interface Hsl {
		h: number;
		s: number;
		l: number;
	}

	interface Particle {
		x: number;
		y: number;
		vx: number; // unit-ish direction vector, scaled by speed at move time
		vy: number;
		baseSpeed: number;
		decay: number;
		opacity: number;
		radius: number;
		shape: 'square' | 'circle';
		color: Hsl;
		rotation: number;
		rotateVel: number;
		tilt: number;
		tiltVel: number;
		tiltSin: number; // random ±1, flips which way the shear leans
		tiltCos: number;
		roll: number;
		rollVel: number;
		wobble: number;
		wobbleVel: number;
		wobbleMove: number;
	}

	interface Burst {
		x: number; // 0..1 of the viewport
		y: number;
		angle: number; // degrees, 90 is straight up
		spread: number;
		startVelocity: number;
		count: number;
		decay: number;
		scalar: number;
	}

	const TAU = Math.PI * 2;
	// per-tick unit is 1/60s, deltas scale every rate so it's time-based
	const FPS = 60;
	const MAX_TICKS_PER_SEC = 120; // the engine's own fpsLimit, so a 144hz screen doesn't tick faster
	const GRAVITY = 9.81; // times the call's gravity of 1
	const SPEED_FACTOR = 3;
	const SIZE_FACTOR = 5;
	const WOBBLE_DISTANCE = 30;
	const DARKEN = 25; // lightness points the back of a flipped piece loses
	// 1 -> 0 at 1% per tick
	const OPACITY_PER_TICK = 0.01;
	// warmer than the bundle's default rainbow, coral through violet
	const COLORS = ['#ff595e', '#ff924c', '#ffca3a', '#8ac926', '#2ec4b6', '#1982c4', '#6a4c93', '#ff70a6'];
	// the bundle's reach runs past a normal window, so shrink it by this factor
	// (distance goes with 1 / (1 - decay)) without slowing the burst
	const RANGE = 0.55;

	// a cannon in each bottom corner firing inward, five waves getting wider and softer
	const SIDES = [0, 1]; // x: left corner, right corner
	const WAVES: ReadonlyArray<Omit<Burst, 'x'>> = [
		{ y: 0.9, angle: 55, spread: 26, startVelocity: 55, count: 200, decay: 0.94, scalar: 1.5 },
		{ y: 0.9, angle: 55, spread: 60, startVelocity: 40, count: 160, decay: 0.94, scalar: 1 },
		{ y: 0.9, angle: 55, spread: 100, startVelocity: 40, count: 280, decay: 0.91, scalar: 1.2 },
		{ y: 0.9, angle: 55, spread: 120, startVelocity: 25, count: 80, decay: 0.92, scalar: 1.8 },
		{ y: 0.9, angle: 55, spread: 120, startVelocity: 45, count: 80, decay: 0.94, scalar: 1.5 }
	];
	const BURSTS: readonly Burst[] = WAVES.flatMap((w) =>
		SIDES.map((x) => ({ ...w, x, angle: x === 0 ? w.angle : 180 - w.angle }))
	);

	function hexToHsl(hex: string): Hsl {
		const n = parseInt(hex.slice(1), 16);
		const r = ((n >> 16) & 255) / 255;
		const g = ((n >> 8) & 255) / 255;
		const b = (n & 255) / 255;
		const max = Math.max(r, g, b);
		const min = Math.min(r, g, b);
		const l = (max + min) / 2;
		const d = max - min;
		if (d === 0) return { h: 0, s: 0, l: l * 100 };
		const s = d / (1 - Math.abs(2 * l - 1));
		const h =
			max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
		return { h: ((h * 60 + 360) % 360), s: s * 100, l: l * 100 };
	}
	const PALETTE = COLORS.map(hexToHsl);

	const rand = (a: number, b: number) => a + Math.random() * (b - a);
	const sign = () => (Math.random() >= 0.5 ? 1 : -1);

	export function fire(): void {
		if (reducedMotion() || !canvas) return;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;

		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		const w = innerWidth;
		const h = innerHeight;
		canvas.width = w * dpr;
		canvas.height = h * dpr;

		// narrower windows get a shorter reach
		const reach = RANGE * Math.min(1, w / 1100);
		const particles: Particle[] = [];
		for (const b of BURSTS) {
			const decay = 1 - (1 - b.decay) / reach;
			const dir = (-b.angle * Math.PI) / 180;
			const half = (b.spread * Math.PI) / 360;
			for (let i = 0; i < b.count; i++) {
				const a = dir + rand(-half, half);
				const len = Math.random();
				particles.push({
					x: b.x * w,
					y: b.y * h,
					vx: Math.cos(a) * len,
					vy: Math.sin(a) * len,
					baseSpeed: b.startVelocity * SPEED_FACTOR,
					decay,
					opacity: 1,
					radius: SIZE_FACTOR * b.scalar,
					shape: Math.random() < 0.5 ? 'square' : 'circle',
					color: PALETTE[Math.floor(Math.random() * PALETTE.length)]!,
					rotation: rand(0, TAU),
					rotateVel: (sign() * 60 * Math.random()) / 360,
					tilt: rand(0, TAU),
					tiltVel: (sign() * 60 * Math.random()) / 360,
					tiltSin: sign(),
					tiltCos: sign(),
					roll: rand(0, TAU),
					rollVel: rand(15, 25) / 360,
					wobble: rand(0, TAU),
					wobbleVel: rand(-15, 15) / 360,
					wobbleMove: 1 // range only affects wobble angle speed
				});
			}
		}

		let last = performance.now();
		function frame(now: number) {
			const c = ctx!;
			const dt = now - last;
			if (dt < 1000 / MAX_TICKS_PER_SEC) {
				requestAnimationFrame(frame);
				return;
			}
			last = now;
			// a long stall (backgrounded tab) shouldn't teleport everything on the next frame
			const f = (FPS * Math.min(dt, 100)) / 1000;

			c.setTransform(1, 0, 0, 1, 0, 0);
			c.clearRect(0, 0, canvas!.width, canvas!.height);
			let alive = false;

			for (const p of particles) {
				if (p.opacity <= 0) continue;
				alive = true;

				p.opacity -= OPACITY_PER_TICK * f;
				p.rotation = (p.rotation + p.rotateVel * f) % TAU;
				p.tilt = (p.tilt + p.tiltVel * f) % TAU;
				p.roll = (p.roll + p.rollVel * f) % TAU;

				// wobble nudges position directly, cosine sideways and |sine| down
				p.wobble = (p.wobble + p.wobbleVel * f) % TAU;
				const wd = (p.wobbleMove * f * WOBBLE_DISTANCE) / (1000 / FPS);
				p.x += wd * Math.cos(p.wobble);
				p.y += wd * Math.abs(Math.sin(p.wobble));

				// gravity nudges the direction, decay bleeds it off, speed folds in the tick delta
				const speed = p.baseSpeed * f * 0.5;
				if (speed) p.vy += (GRAVITY * f) / (FPS * speed);
				p.vx *= p.decay;
				p.vy *= p.decay;
				p.x += p.vx * speed;
				p.y += p.vy * speed;

				if (p.opacity <= 0) continue;

				const back = Math.sin(p.roll) < 0; // vertical roll, so the back is the negative half
				const l = back ? p.color.l - DARKEN : p.color.l;
				c.fillStyle = `hsla(${p.color.h}, ${p.color.s}%, ${l}%, ${p.opacity})`;

				const cr = Math.cos(p.rotation);
				const sr = Math.sin(p.rotation);
				c.setTransform(
					cr * dpr,
					sr * Math.cos(p.tilt) * p.tiltCos * dpr,
					-sr * Math.sin(p.tilt) * p.tiltSin * dpr,
					cr * Math.sin(p.roll) * dpr,
					p.x * dpr,
					p.y * dpr
				);
				c.beginPath();
				if (p.shape === 'circle') c.arc(0, 0, p.radius, 0, TAU);
				else {
					const r = p.radius * Math.SQRT1_2;
					c.rect(-r, -r, r * 2, r * 2);
				}
				c.closePath();
				c.fill();
			}
			c.setTransform(1, 0, 0, 1, 0, 0);
			if (alive) requestAnimationFrame(frame);
			else c.clearRect(0, 0, canvas!.width, canvas!.height);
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
