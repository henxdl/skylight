export class SkywardError extends Error {
	override readonly name = 'SkywardError';
	readonly kind: string;

	constructor(kind: string, message: string, _context: { step?: string; status?: number; snippet?: string; cause?: unknown } = {}) {
		super(message);
		this.kind = kind;
	}
}
