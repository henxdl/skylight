// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// login may come in as an email; keep only what's before the @
export function loginName(raw: string): string {
	const t = raw.trim();
	const at = t.indexOf('@');
	return at === -1 ? t : t.slice(0, at).trim();
}
