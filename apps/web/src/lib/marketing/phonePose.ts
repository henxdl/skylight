// where the home page phone is at scroll progress t, shared by the live 3d view and the frame fallback

export interface PhonePose {
	ry: number; // degrees
	rx: number;
	rz: number;
	y: number; // fraction of the phone's height, positive is down
	s: number;
}

// enough for ~45fps over a slow scroll through the turn, a fast scroll just lands on fewer of them
export const FRAMES = 120;
// share of the scroll spent rising with the back showing before it turns
export const HOLD = 0.45;

// css-style cubic-bezier, x solved by bisection
export function bezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
	const at = (a: number, b: number, s: number) =>
		3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
	return (t) => {
		let lo = 0;
		let hi = 1;
		for (let n = 0; n < 24; n++) {
			const mid = (lo + hi) / 2;
			if (at(x1, x2, mid) < t) lo = mid;
			else hi = mid;
		}
		return at(y1, y2, (lo + hi) / 2);
	};
}

const turn = bezier(0.55, 0, 0.15, 1);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export function poseAt(t: number): PhonePose {
	const c = Math.min(1, Math.max(0, t));
	if (c < HOLD) {
		const k = 1 - (1 - c / HOLD) ** 2;
		return {
			ry: lerp(-180, -164, k),
			rx: 8,
			rz: lerp(10, 4, k),
			y: lerp(0.27, 0.06, k),
			s: lerp(0.84, 0.92, k)
		};
	}
	const k = turn((c - HOLD) / (1 - HOLD));
	return {
		ry: lerp(-164, 0, k),
		rx: lerp(8, 0, k),
		rz: lerp(4, 0, k),
		y: lerp(0.06, 0, k),
		s: lerp(0.92, 1, k)
	};
}
