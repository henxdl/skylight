// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { typedVisit } from './returning';

const h = (o: Record<string, string>) => new Headers(o);

describe('typedVisit', () => {
	it('is true for a typed or autocompleted address', () => {
		expect(typedVisit(h({ 'sec-fetch-site': 'none', 'sec-fetch-mode': 'navigate' }))).toBe(true);
	});
	it('is false for a click from search or a link inside the site', () => {
		expect(typedVisit(h({ 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate' }))).toBe(false);
		expect(typedVisit(h({ 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'navigate' }))).toBe(false);
		expect(typedVisit(h({ 'sec-fetch-site': 'same-site', 'sec-fetch-mode': 'navigate' }))).toBe(false);
	});
	it('is false when the browser sends no fetch metadata', () => {
		expect(typedVisit(h({}))).toBe(false);
	});
});
