export type SkywardErrorKind =
	| 'credentials'
	| 'expired'
	| 'transport'
	| 'protocol'
	| 'parse'
	| 'rate-limited';

export interface SkywardErrorContext {
	step?: string;
	status?: number;
	snippet?: string;
	// skyward's own lockout page, not a plain wrong password
	locked?: boolean;
	cause?: unknown;
}

export class SkywardError extends Error {
	override readonly name = 'SkywardError';
	readonly kind: SkywardErrorKind;
	readonly step: string | undefined;
	readonly status: number | undefined;
	readonly snippet: string | undefined;
	readonly locked: boolean;

	constructor(kind: SkywardErrorKind, message: string, context: SkywardErrorContext = {}) {
		super(message, context.cause === undefined ? undefined : { cause: context.cause });
		this.kind = kind;
		this.step = context.step;
		this.status = context.status;
		this.snippet = context.snippet;
		this.locked = context.locked ?? false;
	}


	// safe to show a student, never leaks a step label or upstream snippet
}

export function isSkywardError(value: unknown): value is SkywardError {
	return value instanceof SkywardError;
}
