// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// shared hover for the svg charts, follows the pointer's x in rendered pixels
import { reducedMotion } from '$lib/motion';

// follow time constant, ~85% of the way there after 0.12s
const TAU = 60;

// by x only, the hover target is "which date" so the whole plot width is live
function nearest(xs: readonly number[], px: number): number {
	let best = 0;
	for (let i = 1; i < xs.length; i++) if (Math.abs(xs[i]! - px) < Math.abs(xs[best]! - px)) best = i;
	return best;
}

// the svg letterboxes when the box ratio doesn't match the viewBox, so find the rendered rect
// to keep pointer math and the tooltip position on the drawn shapes
export class ChartHover {
	svg = $state<SVGSVGElement | null>(null);
	// the real point the cursor is on, null when not hovering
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
	#pin: ((e: PointerEvent) => void) | null = null;

	constructor(w: number, h: number) {
		this.#w = w;
		this.#h = h;
	}

	move = (e: PointerEvent, xs: readonly number[], ys: readonly number[]): void => {
		if (!this.svg || xs.length === 0) return;
		const rect = this.svg.getBoundingClientRect();
		const k = Math.min(rect.width / this.#w, rect.height / this.#h);
		this.#k = k;
		this.#offX = (rect.width - this.#w * k) / 2;
		this.#offY = (rect.height - this.#h * k) / 2;
		const i = nearest(xs, (e.clientX - rect.left - this.#offX) / k);
		this.#xs = xs;
		this.#tx = xs[i]!;
		this.#ty = ys[i] ?? 0;
		if (e.pointerType === 'touch') this.#pinTouch();
		// first move after entering, or no motion wanted: land on the point, nothing to trail
		if (this.idx == null || reducedMotion()) {
			this.#show(this.#tx, this.#ty, i);
			return;
		}
		if (!this.#raf) {
			this.#last = performance.now();
			this.#raf = requestAnimationFrame(this.#tick);
		}
	};

	// a lifting finger fires pointerleave too, the tip stays until a tap elsewhere
	leave = (e?: PointerEvent): void => {
		if (e?.pointerType === 'touch' && e.type === 'pointerleave') return;
		this.#hide();
	};

	#hide(): void {
		cancelAnimationFrame(this.#raf);
		this.#raf = 0;
		this.idx = null;
		if (this.#pin) document.removeEventListener('pointerdown', this.#pin, true);
		this.#pin = null;
	}

	#pinTouch(): void {
		if (this.#pin) return;
		this.#pin = (e: PointerEvent) => {
			if (!this.svg?.contains(e.target as Node)) this.#hide();
		};
		document.addEventListener('pointerdown', this.#pin, true);
	}

	#show(u: number, v: number, at?: number): void {
		this.u = u;
		this.v = v;
		this.x = u * this.#k + this.#offX;
		this.y = v * this.#k + this.#offY;
		this.flip = u > this.#w * 0.65;
		this.idx = at ?? nearest(this.#xs, u);
	}

	#tick = (now: number): void => {
		const a = 1 - Math.exp(-(now - this.#last) / TAU);
		this.#last = now;
		const du = this.#tx - this.u;
		const dv = this.#ty - this.v;
		// close enough, stop the loop until the pointer moves again
		if (Math.abs(du) < 0.02 && Math.abs(dv) < 0.02) {
			this.#show(this.#tx, this.#ty, nearest(this.#xs, this.#tx));
			this.#raf = 0;
			return;
		}
		this.#show(this.u + du * a, this.v + dv * a);
		this.#raf = requestAnimationFrame(this.#tick);
	};
}
