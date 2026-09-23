// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { loginName } from './login-name.js';

describe('loginName', () => {
	it('keeps only what comes before the @', () => {
		expect(loginName('123456@k12.pisd.edu')).toBe('123456');
		expect(loginName('jane.doe@example.com')).toBe('jane.doe');
	});

	it('cuts at the first @ when there are several', () => {
		expect(loginName('a@b@c')).toBe('a');
	});

	it('trims, and leaves a plain username alone', () => {
		expect(loginName('  123456  ')).toBe('123456');
		expect(loginName('student_1')).toBe('student_1');
		expect(loginName(' 123456 @pisd.edu')).toBe('123456');
		expect(loginName('bobby.tables@pisd.edu')).toBe('bobby.tables');
	});

	it('gives an empty string for a bare domain, so required-field checks still catch it', () => {
		expect(loginName('@pisd.edu')).toBe('');
		expect(loginName('')).toBe('');
	});
});
