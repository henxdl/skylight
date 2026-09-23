// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { attr, parseHtml, queryAll, queryOne, text } from './dom.js';

// name + photo from the "My Account" button every skyward screen carries, free with any page load
export interface ProfileInfo {
	firstName: string;
	lastName: string;
	// header thumbnail path, or null - fetchProfilePhoto swaps the size segment before fetching
	photoPath: string | null;
}

export function parseProfile(html: string): ProfileInfo | null {
	const doc = parseHtml(html);
	const parts = queryAll(doc, '.utilitiesButtonMain__text--username').map((p) => text(p));
	if (parts.length === 0) return null;
	const src = attr(queryOne(doc, 'img.utilitiesButtonMain__img'), 'src') ?? null;
	return { firstName: parts[0] ?? '', lastName: parts.slice(1).join(' '), photoPath: src };
}
