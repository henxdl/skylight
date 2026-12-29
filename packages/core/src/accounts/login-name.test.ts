// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { hasSkywardDomain, loginName } from './login-name.js';

describe('loginName', () => {
	it('strips a trailing @mypisd.net, whatever its case', () => {
		expect(loginName('123456@mypisd.net')).toBe('123456');
		expect(loginName('jane.doe@MyPISD.NET')).toBe('jane.doe');
	});

	it('leaves any other @ alone', () => {
		expect(loginName('123456@k12.pisd.edu')).toBe('123456@k12.pisd.edu');
		expect(loginName('a@b@c')).toBe('a@b@c');
		expect(loginName('a@mypisd.net@x')).toBe('a@mypisd.net@x');
		expect(loginName('student@mypisd.network')).toBe('student@mypisd.network');
	});

	it('trims, and leaves a plain username alone', () => {
		expect(loginName('  123456  ')).toBe('123456');
		expect(loginName('student_1')).toBe('student_1');
		expect(loginName(' 123456 @mypisd.net ')).toBe('123456');
	});

	it('gives an empty string for a bare domain, so required-field checks still catch it', () => {
		expect(loginName('@mypisd.net')).toBe('');
		expect(loginName('')).toBe('');
	});
});

describe('hasSkywardDomain', () => {
	it('spots the school email form only', () => {
		expect(hasSkywardDomain(' Student@MYPISD.net ')).toBe(true);
		expect(hasSkywardDomain('student')).toBe(false);
		expect(hasSkywardDomain('student@pisd.edu')).toBe(false);
	});
});
