// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { errorRoute, parseClient } from './client.js';

const phone = { phone: true, tier: null };
const t2 = { phone: false, tier: 2 as const };

describe('parseClient', () => {
	it('takes the tier from the session, not the browser', () => {
		expect(parseClient('ctx', 'pwa:account', t2)).toEqual([{ event: 'active', detail: 'pwa:desktop:t2', n: 1 }]);
		expect(parseClient('ctx', 'tab:account', phone)).toEqual([{ event: 'active', detail: 'tab:phone:out', n: 1 }]);
		expect(parseClient('ctx', 'tab:sample', phone)![0]!.detail).toBe('tab:phone:sample');
	});

	it('buckets the time to first grades and counts the step', () => {
		expect(parseClient('funnel', 'first-grades:25000', phone)).toEqual([
			{ event: 'funnel', detail: 'first-grades', n: 1 },
			{ event: 'first-grades', detail: '<30s', n: 1 }
		]);
	});

	it('buckets tab dwell under the route pattern', () => {
		expect(parseClient('dwell', '/app/courses/[id]:45000', phone)).toEqual([{ event: 'dwell', detail: '/app/courses/[id]:<2m', n: 1 }]);
	});

	it('maps push answers and taps to fixed labels', () => {
		expect(parseClient('push', 'perm:denied', phone)).toEqual([{ event: 'push-perm', detail: 'denied', n: 1 }]);
		expect(parseClient('push', 'click:90000', phone)![0]!.detail).toBe('<10m');
		expect(parseClient('push', 'click:', phone)![0]!.detail).toBe('unknown');
	});

	it('accepts known course sources and popups only', () => {
		expect(parseClient('course', 'plain', phone)).toEqual([{ event: 'course-open', detail: 'plain', n: 1 }]);
		expect(parseClient('course', 'alert:NW2', phone)![0]!.detail).toBe('alert:NW2');
		expect(parseClient('popup', 'install:never', phone)![0]!.detail).toBe('install:never');
	});

	it('counts phone steps but leaves qr-redeemed to the server', () => {
		expect(parseClient('phone', 'qr-shown', phone)).toEqual([{ event: 'phone', detail: 'qr-shown', n: 1 }]);
		expect(parseClient('phone', 'push-on', t2)![0]!.detail).toBe('push-on');
		expect(parseClient('phone', 'qr-redeemed', phone)).toBeNull();
	});

	it('refuses anything typed or unknown', () => {
		const bad: Array<[string, string]> = [
			['ctx', 'pwa'],
			['ctx', 'app:account'],
			['funnel', 'hello'],
			['funnel', 'first-grades'],
			['funnel', 'first-grades:x'],
			['dwell', 'my name:100'],
			['dwell', '/app/grades'],
			['course', 'alert:Biology'],
			['push', 'perm:maybe'],
			['popup', 'whatsnew:maybe'],
			['popup', 'evil:act'],
			['phone', 'installed:1'],
			['phone', 'scanned'],
			['nope', 'x']
		];
		for (const [type, detail] of bad) expect(parseClient(type, detail, phone)).toBeNull();
	});
});

describe('errorRoute', () => {
	it('folds paths into known top-level pages', () => {
		expect(errorRoute('/app/courses/:id')).toBe('/app/courses');
		expect(errorRoute('/app')).toBe('/app');
		expect(errorRoute('/grades')).toBe('/app/grades');
		expect(errorRoute('/privacy')).toBe('/privacy');
		expect(errorRoute('/')).toBe('/');
	});

	it('turns anything else into other', () => {
		expect(errorRoute('/app/some-typed-thing')).toBe('other');
		expect(errorRoute('/apple')).toBe('other');
		expect(errorRoute('/wp-admin')).toBe('other');
	});
});
