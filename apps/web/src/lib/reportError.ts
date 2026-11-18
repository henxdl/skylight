// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { redact } from '@skylight/core';

const MAX_REPORTS = 5;
const seen = new Set<string>();

// ids in the path (course ids and so on) must not reach the log
const routeOf = (pathname: string): string => pathname.replace(/\/[^/]*\d[^/]*/g, '/:id').slice(0, 80);

export function reportError(error: unknown, pathname: string = location.pathname): void {
	const e = error instanceof Error ? error : null;
	const name = e && /^[A-Za-z]{1,40}$/.test(e.name) ? e.name : typeof error;
	// a SyntaxError message can quote the text it failed to parse, which may be skyward data
	const message = e && name !== 'SyntaxError' ? redact(e.message).slice(0, 300) : '';
	const route = routeOf(pathname);
	const key = `${route}|${name}|${message}`;
	if (seen.has(key) || seen.size >= MAX_REPORTS) return;
	seen.add(key);
	/* a failed report is dropped, reporting must not loop */
	fetch('/app/api/client-error', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ route, name, message }),
		keepalive: true
	}).catch(() => {});
}
