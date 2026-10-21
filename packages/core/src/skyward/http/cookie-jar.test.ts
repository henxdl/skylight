// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { CookieJar } from './cookie-jar.js';

function res(setCookies: string[]): Response {
	const headers = new Headers();
	for (const c of setCookies) headers.append('set-cookie', c);
	return new Response(null, { headers });
}

describe('CookieJar', () => {
	it('drops only what would be sent to a host', () => {
		const jar = new CookieJar();
		jar.storeFromHeader('a=1; path=/PlanoISDTXSky', 'https://skyward.iscorp.com/PlanoISDTXSky/x');
		jar.storeFromHeader('b=2; Domain=iscorp.com; path=/', 'https://skyward.iscorp.com/');
		jar.storeFromHeader('c=3; path=/', 'https://idp.classlink.com/');
		jar.dropHost('skyward.iscorp.com');
		expect(jar.toJSON().map((c) => c.name)).toEqual(['c']);
	});

	it('reads multiple Set-Cookie headers without folding them together', () => {
		const jar = new CookieJar();
		jar.storeFromResponse(
			res([
				'MSISAuth=aaa; path=/; secure; HttpOnly',
				'MSISAuthenticated=bbb; expires=Wed, 01 Jan 2031 00:00:00 GMT; path=/',
				'MSISLoopDetectionCookie=ccc; path=/'
			]),
			'https://dirsync.example.edu/adfs/ls/'
		);
		expect(jar.size).toBe(3);
		expect(jar.get('MSISAuthenticated')).toBe('bbb');
	});

	it('does not leak one host cookies to another host', () => {
		const jar = new CookieJar();
		jar.storeFromResponse(res(['MSISAuth=secret; path=/']), 'https://dirsync.example.edu/adfs/ls/');
		jar.storeFromResponse(res(['clsession=abc; path=/']), 'https://launchpad.classlink.com/pisd');

		expect(jar.headerFor('https://dirsync.example.edu/adfs/ls/')).toBe('MSISAuth=secret');
		expect(jar.headerFor('https://launchpad.classlink.com/pisd')).toBe('clsession=abc');
		expect(jar.headerFor('https://skyward.iscorp.com/X/Home')).toBeUndefined();
	});

	it('shares a Domain= cookie across subdomains but not siblings', () => {
		const jar = new CookieJar();
		jar.storeFromResponse(
			res(['clsession=abc; Domain=classlink.com; path=/']),
			'https://launchpad.classlink.com/pisd'
		);
		expect(jar.headerFor('https://idp.classlink.com/sso/select/x')).toBe('clsession=abc');
		expect(jar.headerFor('https://classlink.com.evil.test/')).toBeUndefined();
	});

	it('rejects a cookie scoped to a domain the response is not under', () => {
		const jar = new CookieJar();
		jar.storeFromResponse(res(['evil=1; Domain=skyward.iscorp.com']), 'https://attacker.test/x');
		expect(jar.size).toBe(0);
	});

	it('replaces rather than duplicates on re-Set, which is how MSISAuth is upgraded', () => {
		const jar = new CookieJar();
		const url = 'https://dirsync.example.edu/adfs/ls/';
		jar.storeFromResponse(res(['MSISAuth=first; path=/']), url);
		jar.storeFromResponse(res(['MSISAuth=second; path=/']), url);
		expect(jar.size).toBe(1);
		expect(jar.get('MSISAuth')).toBe('second');
	});

	it('treats a past expiry as a deletion', () => {
		const jar = new CookieJar();
		const url = 'https://x.test/';
		jar.storeFromResponse(res(['a=1; path=/']), url);
		jar.storeFromResponse(res(['a=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT']), url);
		expect(jar.size).toBe(0);
	});

	it('honours Max-Age over Expires', () => {
		const jar = new CookieJar();
		jar.storeFromResponse(
			res(['a=1; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=3600']),
			'https://x.test/'
		);
		expect(jar.get('a')).toBe('1');
	});

	it('withholds a Secure cookie from a plaintext request', () => {
		const jar = new CookieJar();
		jar.storeFromResponse(res(['a=1; path=/; Secure']), 'https://x.test/');
		expect(jar.headerFor('http://x.test/')).toBeUndefined();
	});

	it('applies path scoping and orders most-specific first', () => {
		const jar = new CookieJar();
		jar.storeFromResponse(res(['a=root; path=/']), 'https://x.test/');
		jar.storeFromResponse(res(['b=deep; path=/app/sub']), 'https://x.test/app/sub');
		expect(jar.headerFor('https://x.test/app/sub/page')).toBe('b=deep; a=root');
		expect(jar.headerFor('https://x.test/other')).toBe('a=root');
	});

	it('round-trips through JSON so a session can be resumed', () => {
		const jar = new CookieJar();
		jar.storeFromResponse(res(['a=1; path=/; Max-Age=3600']), 'https://x.test/');
		const revived = CookieJar.fromJSON(JSON.parse(JSON.stringify(jar.toJSON())));
		expect(revived.headerFor('https://x.test/')).toBe('a=1');
	});

	it('describes itself without exposing secret values', () => {
		const jar = new CookieJar();
		jar.storeFromResponse(res(['MSISAuth=supersecret; path=/']), 'https://x.test/');
		expect(jar.describe()).toBe('MSISAuth=<redacted>');
	});
});
