// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
export type AuthErrorCode =
	| 'invalid-credentials'
	| 'wrong-password'
	| 'username-taken'
	| 'bad-username'
	| 'username-unchanged'
	| 'weak-password'
	| 'skyward-required'
	| 'skyward-rejected'
	| 'skyward-unreachable'
	| 'skyward-taken'
	| 'skyward-mismatch'
	| 'skyward-domain'
	| 'no-account'
	| 'tier-unavailable'
	| 'no-vault'
	| 'password-mismatch'
	| 'local-login'
	| 'no-store';

const MESSAGES: Record<AuthErrorCode, string> = {
	'invalid-credentials': 'Incorrect username or password.',
	// confirm-password flows only, login keeps the vaguer one so it can't reveal who has an account
	'wrong-password': 'Incorrect password.',
	'username-taken': 'That username is taken. Pick another.',
	'bad-username': 'Use 3 to 64 letters, numbers, dots, dashes or underscores for your username.',
	'username-unchanged': 'That is already your username.',
	'weak-password': 'Use a password of at least 8 characters.',
	'skyward-required': 'Enter your PISD username and password.',
	'skyward-rejected': 'Skyward rejected that username or password.',
	'skyward-unreachable': "Couldn't reach Skyward to check that login. Please try again in a moment.",
	'skyward-taken': 'An account already exists for that Skyward login. Sign in, or reset your password.',
	'skyward-mismatch': 'That Skyward login belongs to a different student than this account.',
	'skyward-domain': 'Enter your PISD username without @mypisd.net.',
	'no-account': 'No Skylight account is linked to that Skyward login.',
	'tier-unavailable': 'That storage option is not enabled on this server.',
	'no-vault': 'This account has no stored Skyward data.',
	'password-mismatch': 'Your Skylight password has to match your Skyward password for this.',
	'local-login': 'Turn off browser-only login in Settings first.',
	'no-store': 'Turn off device-only grades in Settings first.'
};

export class AuthError extends Error {
	override readonly name = 'AuthError';
	constructor(readonly code: AuthErrorCode, options?: { cause?: unknown }) {
		super(MESSAGES[code], options);
	}
}
