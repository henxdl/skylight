// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
export type SkywardErrorKind =
	| 'credentials'
	| 'expired'
	| 'transport'
	| 'protocol'
	| 'parse'
	| 'rate-limited';

// fixed ids for analytics, the free-form step can carry screen paths and browse keys
export type SkywardHop =
	| 'classlink:establish-session'
	| 'classlink:entry'
	| 'adfs:get-login-form'
	| 'adfs:submit-credentials'
	| 'adfs:get-saml-response'
	| 'classlink:consume-adfs-assertion'
	| 'classlink:finalize-session'
	| 'classlink-idp:select-module'
	| 'sts:authenticate-saml-response'
	| 'sts:finalize-session'
	| 'validate:home'
	| 'resume'
	| 'screen'
	| 'browse'
	| 'panel'
	| 'parse'
	| 'message'
	| 'vue'
	| 'bucket'
	| 'attendance'
	| 'assignment-list'
	| 'grid'
	| 'other';

export type SkywardNote = 'timeout' | 'network' | 'challenge' | 'budget';

export interface SkywardErrorContext {
	step?: string;
	status?: number;
	snippet?: string;
	// skyward's own lockout page, not a plain wrong password
	locked?: boolean;
	note?: SkywardNote;
	cause?: unknown;
}

const EXACT_HOPS: ReadonlySet<string> = new Set<SkywardHop>([
	'classlink:establish-session',
	'classlink:entry',
	'adfs:get-login-form',
	'adfs:submit-credentials',
	'adfs:get-saml-response',
	'classlink:consume-adfs-assertion',
	'classlink:finalize-session',
	'classlink-idp:select-module',
	'sts:authenticate-saml-response',
	'sts:finalize-session',
	'validate:home',
	'resume'
]);

const AREA_HOPS: ReadonlySet<string> = new Set<SkywardHop>(['screen', 'browse', 'panel', 'parse', 'message', 'vue', 'bucket', 'attendance', 'assignment-list', 'grid']);

export function hopOf(step: string | undefined): SkywardHop {
	if (!step) return 'other';
	const s = step.replace(/(?::redirect\d+)+$/, '');
	if (EXACT_HOPS.has(s)) return s as SkywardHop;
	const area = /^[a-z-]+/.exec(s)?.[0] ?? '';
	return AREA_HOPS.has(area) ? (area as SkywardHop) : 'other';
}

export class SkywardError extends Error {
	override readonly name = 'SkywardError';
	readonly kind: SkywardErrorKind;
	readonly step: string | undefined;
	readonly status: number | undefined;
	readonly snippet: string | undefined;
	readonly locked: boolean;
	readonly note: SkywardNote | undefined;

	constructor(kind: SkywardErrorKind, message: string, context: SkywardErrorContext = {}) {
		super(message, context.cause === undefined ? undefined : { cause: context.cause });
		this.kind = kind;
		this.step = context.step;
		this.status = context.status;
		this.snippet = context.snippet;
		this.locked = context.locked ?? false;
		this.note = context.note;
	}

	get hop(): SkywardHop {
		return hopOf(this.step);
	}

	// coarse and fixed-shape, safe for analytics: never the message, a url or upstream text
	get detail(): string {
		const status = this.status != null && Number.isInteger(this.status) && this.status >= 100 && this.status < 600 ? `:${this.status}` : '';
		return `${this.kind}:${this.hop}${status}${this.note ? `:${this.note}` : ''}`;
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
