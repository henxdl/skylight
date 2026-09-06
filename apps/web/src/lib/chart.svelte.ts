// shared hover for the svg charts, nearest point by x, reported in rendered pixels

// nearest point to the pointer, by x only - the hover target is "which date", not "exactly on
// the line", so the whole plot width is live, not just a thin band around the drawn path.
// the svg letterboxes when the box ratio doesn't match the viewBox, so find the rendered rect
// to keep pointer math and the tooltip position on the drawn shapes
export class ChartHover {
	svg = $state<SVGSVGElement | null>(null);
	idx = $state<number | null>(null);
	// rendered pixels inside the svg's box, for positioning the tooltip
	x = $state(0);
	y = $state(0);
	// flips the tooltip to the point's left once it'd otherwise run off the right edge
	flip = $state(false);
	readonly #w;
	readonly #h;

	constructor(w: number, h: number) {
		this.#w = w;
		this.#h = h;
	}

	move = (e: PointerEvent, xs: readonly number[], ys: readonly number[]): void => {
		if (!this.svg || xs.length === 0) return;
		const rect = this.svg.getBoundingClientRect();
		const k = Math.min(rect.width / this.#w, rect.height / this.#h);
		const offX = (rect.width - this.#w * k) / 2;
		const offY = (rect.height - this.#h * k) / 2;
		const px = (e.clientX - rect.left - offX) / k;
		let best = 0;
		let bestDist = Infinity;
		for (let i = 0; i < xs.length; i++) {
			const d = Math.abs(xs[i]! - px);
			if (d < bestDist) {
				bestDist = d;
				best = i;
			}
		}
		this.idx = best;
		this.x = xs[best]! * k + offX;
		this.y = (ys[best] ?? 0) * k + offY;
		this.flip = xs[best]! > this.#w * 0.65;
	};

	leave = (): void => {
		this.idx = null;
	};
}
