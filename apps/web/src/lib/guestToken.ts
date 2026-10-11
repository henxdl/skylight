// signed token from the last guest sync, proves which skyward username sent feedback; kept like remembered guest data
const KEY = 'skylight:guest-token';

export function readGuestToken(): string | null {
	try {
		return localStorage.getItem(KEY);
	} catch {
		return null;
	}
}

export function writeGuestToken(token: string): void {
	try {
		localStorage.setItem(KEY, token);
	} catch {
		/* blocked or full; feedback just asks for a fresh guest sign-in */
	}
}

export function dropGuestToken(): void {
	try {
		localStorage.removeItem(KEY);
	} catch {
		/* storage unavailable, nothing to clear */
	}
}
