// scratch: client-side throttle so retries don't hammer skyward
export class Throttle {
	#stamps: number[] = [];

	constructor(
		private readonly max: number,
		private readonly windowMs: number
	) {}

	// a blip that never reached skyward shouldn't cost a slot
	refund(): void {
		this.#stamps.pop();
	}

	take(now = Date.now()): boolean {
		this.#stamps = this.#stamps.filter((t) => now - t < this.windowMs);
		if (this.#stamps.length >= this.max) return false;
		this.#stamps.push(now);
		return true;
	}
}
