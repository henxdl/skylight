// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { SkywardError, hopOf } from './errors.js';

describe('hopOf', () => {
	it('keeps sso hops and strips the redirect suffix follow() adds', () => {
		expect(hopOf('sts:finalize-session')).toBe('sts:finalize-session');
		expect(hopOf('classlink-idp:select-module:redirect2')).toBe('classlink-idp:select-module');
	});

	it('collapses screen paths, browse keys and message shapes to their area', () => {
		expect(hopOf('screen:/Grading/StudentSection/StudentAccess')).toBe('screen');
		expect(hopOf('browse:StudentGrades-abc123')).toBe('browse');
		expect(hopOf('parse:message len=812 iframes=1 ids=a,b')).toBe('parse');
		expect(hopOf('grid:key')).toBe('grid');
	});

	it('falls back to other for anything unlisted or missing', () => {
		expect(hopOf('somewhere:new')).toBe('other');
		expect(hopOf(undefined)).toBe('other');
	});
});

describe('SkywardError.detail', () => {
	it('is kind, hop, status and note, nothing from the message', () => {
		const e = new SkywardError('protocol', 'Skyward said <b>student 12345</b>', { step: 'sts:finalize-session', status: 200, snippet: 'secret' });
		expect(e.detail).toBe('protocol:sts:finalize-session:200');
		expect(new SkywardError('transport', 'x', { step: 'adfs:submit-credentials', note: 'timeout' }).detail).toBe('transport:adfs:submit-credentials:timeout');
		expect(new SkywardError('parse', 'x').detail).toBe('parse:other');
	});
});

describe('SkywardError.userMessage', () => {
	it('distinguishes an account lockout from rejected credentials', () => {
		expect(
			new SkywardError('credentials', 'login rejected', { locked: true }).userMessage
		).toContain('locked this account');
		expect(new SkywardError('credentials', 'login rejected').userMessage).toContain(
			'username or password was not accepted'
		);
	});
});
