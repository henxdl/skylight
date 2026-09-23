// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// shared hover for the svg charts, follows the pointer's x in rendered pixels
import { reducedMotion } from '$lib/motion';

// follow time constant, ~85% of the way there after 0.12s
const TAU = 60;

// by x only, the hover target is "which date" so the whole plot width is live
// y follows the drawn curve (catmull-rom, same control points as OverallChart's smooth())
function lineAt(
	xs: readonly number[],
	ys: readonly number[],
	px: number,
	curve: boolean
): { x: number; y: number } {
	const n = xs.length;
	const x = Math.min(Math.max(px, xs[0]!), xs[n - 1]!);
	if (n === 1) return { x, y: ys[0] ?? 0 };
	let i = 0;
	while (i < n - 2 && x > xs[i + 1]!) i++;
	const x1 = xs[i]!;
	const x2 = xs[i + 1]!;
	const y1 = ys[i] ?? 0;
	const y2 = ys[i + 1] ?? 0;
	if (x2 === x1) return { x, y: y2 };
	if (!curve || n < 3) return { x, y: y1 + ((x - x1) / (x2 - x1)) * (y2 - y1) };
	const x0 = xs[i - 1] ?? x1;
	const x3 = xs[i + 2] ?? x2;
	const y0 = ys[i - 1] ?? y1;
	const y3 = ys[i + 2] ?? y2;
	const cx1 = x1 + (x2 - x0) / 6;
	const cx2 = x2 - (x3 - x1) / 6;
	const cy1 = y1 + (y2 - y0) / 6;
	const cy2 = y2 - (y3 - y1) / 6;
	const bez = (a: number, b: number, c: number, d: number, t: number): number => {
		const u = 1 - t;
		return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
	};
	// x(t) is monotone here, so bisect for the t that lands on the pointer's x
	let lo = 0;
	let hi = 1;
	for (let k = 0; k < 20; k++) {
		const mid = (lo + hi) / 2;
		if (bez(x1, cx1, cx2, x2, mid) < x) lo = mid;
		else hi = mid;
	}
	return { x, y: bez(y1, cy1, cy2, y2, (lo + hi) / 2) };
}

// the svg letterboxes when the box ratio doesn't match the viewBox, so find the rendered rect
// to keep pointer math and the tooltip position on the drawn shapes
export class ChartHover {
	svg = $state<SVGSVGElement | null>(null);
	// nearest point to the shown position, for labels, null when not hovering
	idx = $state<number | null>(null);
	// shown position in viewBox units, eases toward the pointer so the guide and tooltip trail it
	u = $state(0);
	v = $state(0);
	// rendered pixels inside the svg's box, for positioning the tooltip
	x = $state(0);
	y = $state(0);
	// flips the tooltip to the point's left once it'd otherwise run off the right edge
	flip = $state(false);
	readonly #w;
	readonly #h;
	#xs: readonly number[] = [];
	#k = 1;
	#offX = 0;
	#offY = 0;
	#tx = 0;
	#ty = 0;
	#raf = 0;
	#last = 0;

	constructor(w: number, h: number) {
		this.#w = w;
		this.#h = h;
	}

	move = (e: PointerEvent, xs: readonly number[], ys: readonly number[], curve = false): void => {
		if (!this.svg || xs.length === 0) return;
		const rect = this.svg.getBoundingClientRect();
		const k = Math.min(rect.width / this.#w, rect.height / this.#h);
		this.#k = k;
		this.#offX = (rect.width - this.#w * k) / 2;
		this.#offY = (rect.height - this.#h * k) / 2;
		const at = lineAt(xs, ys, (e.clientX - rect.left - this.#offX) / k, curve);
		this.#xs = xs;
		this.#tx = at.x;
		this.#ty = at.y;
		// first move after entering, or no motion wanted: land on the pointer, nothing to trail
		if (this.idx == null || reducedMotion()) {
			this.#show(at.x, at.y);
			return;
		}
		if (!this.#raf) {
			this.#last = performance.now();
			this.#raf = requestAnimationFrame(this.#tick);
		}
	};

	leave = (): void => {
		cancelAnimationFrame(this.#raf);
		this.#raf = 0;
		this.idx = null;
	};

	#show(u: number, v: number): void {
		this.u = u;
		this.v = v;
		this.x = u * this.#k + this.#offX;
		this.y = v * this.#k + this.#offY;
		this.flip = u > this.#w * 0.65;
		let best = 0;
		let bestDist = Infinity;
		for (let i = 0; i < this.#xs.length; i++) {
			const d = Math.abs(this.#xs[i]! - u);
			if (d < bestDist) {
				bestDist = d;
				best = i;
			}
		}
		this.idx = best;
	}

	#tick = (now: number): void => {
		const a = 1 - Math.exp(-(now - this.#last) / TAU);
		this.#last = now;
		const du = this.#tx - this.u;
		const dv = this.#ty - this.v;
		// close enough, stop the loop until the pointer moves again
		if (Math.abs(du) < 0.02 && Math.abs(dv) < 0.02) {
			this.#show(this.#tx, this.#ty);
			this.#raf = 0;
			return;
		}
		this.#show(this.u + du * a, this.v + dv * a);
		this.#raf = requestAnimationFrame(this.#tick);
	};
}
