// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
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

	get retryable(): boolean {
		return this.kind === 'transport' || this.kind === 'expired';
	}

	// safe to show a student, never leaks a step label or upstream snippet
	get userMessage(): string {
		switch (this.kind) {
			case 'credentials':
				return this.locked
					? 'Skyward locked this account after too many failed sign-ins. Wait a while, or ask your school to unlock it, then try again.'
					: 'That username or password was not accepted. Note this is your district login, not a Skylight password.';
			case 'expired':
				return 'Your Skyward session expired. Sign in again.';
			case 'rate-limited':
				return 'Skyward is rate-limiting sign-ins right now. Wait a minute and try again.';
			case 'transport':
				return 'Could not reach Skyward. It may be down, or the district network may be blocking us.';
			case 'protocol':
			case 'parse':
				return 'Skyward returned something Skylight did not understand. This usually means the district changed their portal.';
		}
	}
}

export function isSkywardError(value: unknown): value is SkywardError {
	return value instanceof SkywardError;
}
