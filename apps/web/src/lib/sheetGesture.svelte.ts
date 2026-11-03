// pull-to-close for sheets, from the top bar, the body or the wheel
import { haptic } from '$lib/haptics';
import { ms } from '$lib/motion';

const DRAG_CLOSE = 140; // px pulled before letting go closes it
// a pause this long before letting go means it was set down, not flicked
const FLICK_STALE = 80;
const WHEEL_CLOSE = 440; // summed upward delta, about four mouse-wheel notches, desktop wants a deliberate scroll
const WHEEL_GAP = 450;
// outlasts gaps inside a steady scroll, inertia keeps restarting it
const WHEEL_REST = 60;
const WHEEL_TOP = 8;
// touchpad and free-spin momentum trails off in deltas this small long after the page stops
const WHEEL_STILL = 4;
// a stop has to clearly outlast the gaps between steps of the scroll that came before it
const WHEEL_RHYTHM = 2.5;
const WHEEL_STREAM = 400;

// the incognito view transition overlay can land a press on html
export const incogWave = (): boolean => document.documentElement.classList.contains('incog-wave');

const offscreen = (): number => (typeof window !== 'undefined' ? window.innerHeight : 1000);

export class SheetGesture {
	dragY = $state(0);
	dragging = $state(false);
	// tells the panel transform to track the wheel 1:1, reusing dragging would trip our own guard
	#wheeling = $state(false);
	// how the sheet travels once let go: back to rest with a small overshoot, or off the bottom
	#settle = $state<'rest' | 'bounce' | 'away'>('rest');
	#settleMs = $state(200);

	#close: () => void;
	#locked: () => boolean;
	#closeTimer: ReturnType<typeof setTimeout> | undefined;
	#body: HTMLElement | null = null;
	#panel: Element | null = null;

	// the pointer that grabbed the bar, a second finger or stray mouse can't hijack the drag
	#dragId: number | null = null;
	#dragStart = 0;
	// release velocity in px/ms, smoothed over the last few moves so a flick counts but a jitter doesn't
	#vel = 0;
	#lastY = 0;
	#lastAt = 0;
	#pastClose = false;

	// the pull is measured from where the finger was when the body hit its top
	#pullX = 0;
	#pullY: number | null = null;
	#pulling = false;
	#pullOff = false;

	#wheelAcc = 0;
	#wheelAt = 0;
	#wheelArmed = false;
	#wheelBeat = 0;
	#wheelClosing = false;
	#wheelTimer: ReturnType<typeof setTimeout> | undefined;

	constructor(close: () => void, locked: () => boolean = () => false) {
		this.#close = close;
		this.#locked = locked;
	}

	get transition(): string {
		if (this.dragging || this.#wheeling) return 'none';
		if (this.#settle === 'bounce') return `transform ${ms(this.#settleMs)}ms cubic-bezier(0.34, 1.7, 0.5, 1)`;
		if (this.#settle === 'away') return `transform ${ms(this.#settleMs)}ms cubic-bezier(0.3, 0.6, 0.6, 1)`;
		return `transform ${ms(200)}ms ease`;
	}

	reset(): void {
		clearTimeout(this.#closeTimer);
		clearTimeout(this.#wheelTimer);
		this.#stopDrag();
		this.dragY = 0;
		this.dragging = false;
		this.#settle = 'rest';
		this.#pulling = false;
		this.#pullY = null;
		this.#wheelAcc = 0;
		this.#wheelArmed = false;
		this.#wheelBeat = 0;
		this.#wheelClosing = false;
		this.#wheeling = false;
		this.#wheelAt = performance.now();
	}

	destroy(): void {
		clearTimeout(this.#closeTimer);
		clearTimeout(this.#wheelTimer);
		this.#stopDrag();
	}

	bind(body: HTMLElement, wheel: boolean): () => void {
		this.#body = body;
		this.#panel = body.closest('[data-sheet]');
		const opts = { passive: true };
		body.addEventListener('touchstart', this.#touchStart, opts);
		body.addEventListener('touchmove', this.#touchMove, { passive: false });
		body.addEventListener('touchend', this.#touchEnd);
		body.addEventListener('touchcancel', this.#touchEnd);
		if (wheel) {
			// on window: chrome pins a wheel's events to the first element it hit
			addEventListener('wheel', this.#wheel, { passive: true, capture: true });
			body.addEventListener('scroll', this.#scrolled, { passive: true, capture: true });
		}
		return () => {
			clearTimeout(this.#wheelTimer);
			body.removeEventListener('touchstart', this.#touchStart);
			body.removeEventListener('touchmove', this.#touchMove);
			body.removeEventListener('touchend', this.#touchEnd);
			body.removeEventListener('touchcancel', this.#touchEnd);
			removeEventListener('wheel', this.#wheel, { capture: true });
			body.removeEventListener('scroll', this.#scrolled, { capture: true });
		};
	}

	grab = (e: PointerEvent): void => {
		if (e.pointerType === 'mouse' && e.button !== 0) return;
		if (this.#locked() || this.#dragId !== null || (e.target as Element).closest('button')) return;
		// a mouse press would start a text selection or native drag in the body below and fight the pull
		if (e.pointerType === 'mouse') e.preventDefault();
		this.#begin(e.clientY - this.dragY, e.clientY, e.timeStamp);
		this.#dragId = e.pointerId;
		try {
			(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		} catch {
			/* pointer already gone; the window listeners below still end the drag */
		}
		// on window, not the handle: if capture is refused or lost the release would never reach the
		// bar and the sheet would stay stuck to the cursor
		addEventListener('pointermove', this.#move);
		addEventListener('pointerup', this.#drop);
		addEventListener('pointercancel', this.#drop);
	};

	#begin(start: number, y: number, at: number) {
		clearTimeout(this.#closeTimer);
		this.#settle = 'rest';
		this.dragging = true;
		this.#dragStart = start;
		this.#vel = 0;
		this.#pastClose = false;
		this.#lastY = y;
		this.#lastAt = at;
	}

	#stopDrag() {
		this.#dragId = null;
		removeEventListener('pointermove', this.#move);
		removeEventListener('pointerup', this.#drop);
		removeEventListener('pointercancel', this.#drop);
	}

	#track(y: number, at: number) {
		const dt = at - this.#lastAt;
		// mice can fire moves well under a frame apart, a floor keeps one tiny gap from reading as a flick
		if (dt > 0) this.#vel = this.#vel * 0.6 + ((y - this.#lastY) / Math.max(dt, 8)) * 0.4;
		this.#lastY = y;
		this.#lastAt = at;
		const raw = Math.max(0, y - this.#dragStart);
		// a detent each way across the close point, so you feel where letting go will shut it
		if (raw > DRAG_CLOSE !== this.#pastClose) {
			this.#pastClose = raw > DRAG_CLOSE;
			haptic('tick');
		}
		this.dragY = raw;
	}

	#release(at: number) {
		this.dragging = false;
		if (at - this.#lastAt > FLICK_STALE) this.#vel = 0;
		const off = offscreen();
		// far enough, or a quick downward flick
		if (!this.#locked() && (this.dragY > DRAG_CLOSE || (this.dragY > 24 && this.#vel > 0.9))) {
			// carries the release speed down, never slower than a gentle slide
			this.#settleMs = Math.round(Math.min(420, Math.max(180, (off - this.dragY) / Math.max(this.#vel, 1.4))));
			this.#settle = 'away';
			haptic('close');
			this.dragY = off;
			this.#closeTimer = setTimeout(this.#close, this.#settleMs);
		} else {
			this.#settle = 'bounce';
			// lands with the overshoot, not when let go
			setTimeout(() => haptic('tap'), 140);
			this.#settleMs = 520;
			this.dragY = 0;
		}
	}

	#move = (e: PointerEvent): void => {
		if (!this.dragging || e.pointerId !== this.#dragId) return;
		// button let go somewhere we never heard about (outside the window, devtools)
		if (e.pointerType === 'mouse' && e.buttons === 0) return this.#drop(e);
		this.#track(e.clientY, e.timeStamp);
	};

	#drop = (e: PointerEvent): void => {
		if (e.pointerId !== this.#dragId) return;
		this.#stopDrag();
		if (this.dragging) this.#release(e.timeStamp);
	};

	#nested(t: EventTarget | null): boolean {
		return (t as Element | null)?.closest?.('[data-sheet]') !== this.#panel;
	}

	#over(e: WheelEvent): boolean {
		const r = this.#panel?.getBoundingClientRect();
		if (!r || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return false;
		const sheet = (e.target as Element | null)?.closest?.('[data-sheet]');
		return !sheet || sheet === this.#panel;
	}

	#atTop(t: EventTarget | null, slack = 0): boolean {
		for (let n = t as Element | null; n; n = n.parentElement) {
			if (n.scrollTop > slack) return false;
			if (n === this.#body) break;
		}
		return true;
	}

	#touchStart = (e: TouchEvent): void => {
		const t = e.touches[0];
		if (!t) return;
		this.#pulling = false;
		this.#pullOff = this.#locked() || this.#nested(e.target) || !!(e.target as Element).closest('textarea, [data-nopull]');
		this.#pullX = t.clientX;
		this.#pullY = this.#atTop(e.target) ? t.clientY : null;
	};

	#touchMove = (e: TouchEvent): void => {
		const t = e.touches[0];
		if (!t || this.#pullOff) return;
		if (!this.#atTop(e.target)) {
			this.#pullY = null;
			return;
		}
		if (this.#pullY === null) {
			this.#pullX = t.clientX;
			this.#pullY = t.clientY;
		}
		const dy = t.clientY - this.#pullY;
		// a mostly sideways drag (chart scrubbing) isn't a pull
		if (!this.#pulling && (dy < 6 || dy < Math.abs(t.clientX - this.#pullX))) return;
		if (dy <= 0) {
			// finger back above where the pull began, hand it to scrolling
			this.#pulling = false;
			this.#pullY = t.clientY;
			this.dragging = false;
			this.dragY = 0;
			return;
		}
		if (!this.#pulling) {
			this.#pulling = true;
			this.#begin(this.#pullY, t.clientY, e.timeStamp);
		}
		this.#track(t.clientY, e.timeStamp);
		if (e.cancelable) e.preventDefault();
	};

	#touchEnd = (e: TouchEvent): void => {
		const was = this.#pulling;
		this.#pulling = false;
		this.#pullY = null;
		if (was) this.#release(e.timeStamp);
	};

	#wheelRelease() {
		clearTimeout(this.#wheelTimer);
		this.#wheelAcc = 0;
		this.#wheeling = false;
		if (!this.#wheelClosing) this.dragY = 0;
	}

	#scrolled = (): void => {
		this.#wheelAt = performance.now();
		if ((this.#body?.scrollTop ?? 0) <= WHEEL_TOP) return;
		this.#wheelArmed = false;
		if (this.#wheelAcc) this.#wheelRelease();
	};

	// arms only after a stop near the top, so momentum can't close it
	#wheel = (e: WheelEvent): void => {
		if (this.dragging || this.#wheelClosing || e.ctrlKey || this.#locked() || !this.#over(e)) return;
		const now = performance.now();
		const quiet = now - this.#wheelAt;
		// line-mode wheels (firefox) report 3 per notch instead of ~100 pixels
		const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
		const still = Math.abs(dy) < WHEEL_STILL;
		const rest = Math.max(WHEEL_REST, this.#wheelBeat * WHEEL_RHYTHM);
		if (!still) {
			this.#wheelAt = now;
			this.#wheelBeat = quiet >= WHEEL_STREAM ? 0 : this.#wheelBeat ? this.#wheelBeat * 0.6 + quiet * 0.4 : quiet;
		}
		const inside = this.#body?.contains(e.target as Node);
		// only the body scrolls natively, the bar and frame above it would swallow the wheel
		if (!inside && this.#body) this.#body.scrollTop += dy;
		const from = inside ? e.target : this.#body;
		if ((dy > 0 && !still) || !this.#atTop(from, WHEEL_TOP)) {
			this.#wheelArmed = false;
			if (this.#wheelAcc) this.#wheelRelease();
			return;
		}
		if (!this.#wheelArmed && dy < 0 && !still && quiet >= rest) {
			this.#wheelArmed = true;
			this.#wheelAcc = 0;
		}
		if (!this.#wheelArmed || dy === 0) return;
		this.#wheelAcc -= dy;
		clearTimeout(this.#wheelTimer);
		if (this.#wheelAcc >= WHEEL_CLOSE) {
			this.#wheelClosing = true;
			this.#wheeling = false;
			this.dragY = offscreen();
			haptic('close');
			this.#closeTimer = setTimeout(this.#close, 200);
			return;
		}
		this.#wheeling = true;
		this.dragY = this.#wheelAcc * 0.28;
		this.#wheelTimer = setTimeout(() => this.#wheelRelease(), WHEEL_GAP);
	};
}
