// login may come in as an email; keep only what's before the @
export function loginName(raw: string): string {
	const at = raw.indexOf('@');
	return at === -1 ? raw : raw.slice(0, at);
}
