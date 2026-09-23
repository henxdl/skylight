// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { redact, redactCookieHeader, redactDeep, redactUrl } from './redact.js';

describe('redact', () => {
	it('strips a SAML assertion XML document', () => {
		const input = '<samlp:Response ID="_x"><Assertion>John Pork</Assertion></samlp:Response>';
		expect(redact(input)).toBe('<SAML:redacted>');
	});

	it('strips long base64 blobs such as encoded assertions', () => {
		const blob = 'A'.repeat(120);
		expect(redact(`SAMLResponse=${blob}`)).not.toContain(blob);
	});

	it('strips credential form fields', () => {
		expect(redact('UserName=ad.pisd.edu%5Cstudent&Password=hunter2')).not.toContain('hunter2');
	});

	it('strips email addresses', () => {
		expect(redact('upn student@ad.example.edu ok')).toBe('upn <redacted:email> ok');
	});

	it('leaves ordinary text alone', () => {
		expect(redact('GET /Home/StudentAccess/Home -> 302')).toBe(
			'GET /Home/StudentAccess/Home -> 302'
		);
	});
});

describe('redactCookieHeader', () => {
	it('keeps cookie names but hides secret values', () => {
		const out = redactCookieHeader('MSISAuth=abc; theme=dark; clsession=xyz');
		expect(out).toBe('MSISAuth=<redacted>; theme=dark; clsession=<redacted>');
	});
});

describe('redactUrl', () => {
	it('keeps origin and path, drops every query value', () => {
		expect(redactUrl('https://dirsync.example.edu/adfs/ls/x.aspx?SAMLRequest=abc&RelayState=e30')).toBe(
			'https://dirsync.example.edu/adfs/ls/x.aspx?SAMLRequest=<redacted>&RelayState=<redacted>'
		);
	});

	it('survives a non-URL string', () => {
		expect(redactUrl('not a url')).toBe('not a url');
	});
});

describe('redactDeep', () => {
	it('redacts by key name as well as by value shape', () => {
		expect(redactDeep({ password: 'hunter2', step: 'dirsync', nested: { clsession: 'x' } })).toEqual({
			password: '<redacted>',
			step: 'dirsync',
			nested: { clsession: '<redacted>' }
		});
	});
});
