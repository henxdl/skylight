import { describe, expect, it } from 'vitest';
import { appHref, appLocation, appPath, siteHref } from './site';

describe('appLocation', () => {
	it('keeps the app under /app on pages.dev, previews included', () => {
		expect(appLocation('skylight-app.pages.dev')).toEqual({ base: '', subdomain: false });
		expect(appLocation('abc123.skylight-app.pages.dev')).toEqual({ base: '', subdomain: false });
	});

	it('keeps the app under /app on local and IP hosts', () => {
		expect(appLocation('localhost:5173')).toEqual({ base: '', subdomain: false });
		expect(appLocation('127.0.0.1:8788')).toEqual({ base: '', subdomain: false });
		expect(appLocation('[::1]:5173')).toEqual({ base: '', subdomain: false });
	});

	it('puts the app on app.<domain> for a custom domain', () => {
		expect(appLocation('skylight.example')).toEqual({
			base: 'https://app.skylight.example',
			subdomain: true
		});
	});

	it('uses the bare domain when the site is served from www', () => {
		expect(appLocation('www.skylight.example')).toEqual({
			base: 'https://app.skylight.example',
			subdomain: true
		});
	});

	it('ignores case and ports', () => {
		expect(appLocation('WWW.Skylight.Example:443')).toEqual({
			base: 'https://app.skylight.example',
			subdomain: true
		});
	});
});

describe('appHref', () => {
	it('returns the /app path unchanged on pages.dev', () => {
		expect(appHref('skylight-app.pages.dev', '/app/login')).toBe('/app/login');
		expect(appHref('skylight-app.pages.dev', '/app')).toBe('/app');
	});

	it('moves the app to the root of app.<domain> on a custom domain', () => {
		expect(appHref('skylight.example', '/app/login')).toBe('https://app.skylight.example/login');
		expect(appHref('www.skylight.example', '/app/guest')).toBe(
			'https://app.skylight.example/guest'
		);
		expect(appHref('skylight.example', '/app')).toBe('https://app.skylight.example/');
	});

	it('leaves site paths alone', () => {
		expect(appHref('skylight.example', '/features')).toBe('/features');
		expect(appHref('skylight.example', '/application')).toBe('/application');
	});
});

describe('appPath', () => {
	it('maps the subdomain root onto the app and its paths onto /app', () => {
		expect(appPath(new URL('https://app.getskylight.one/'))).toBe('/app');
		expect(appPath(new URL('https://app.getskylight.one/grades'))).toBe('/app/grades');
		expect(appPath(new URL('https://app.getskylight.one/login'))).toBe('/app/login');
	});

	it('sends a bare /guest to the guest notice on any host', () => {
		expect(appPath(new URL('https://getskylight.one/guest'))).toBe('/app/guest');
		expect(appPath(new URL('http://localhost:5173/guest'))).toBe('/app/guest');
	});

	it('leaves /app paths and the rest of the site alone', () => {
		expect(appPath(new URL('https://app.getskylight.one/app/grades'))).toBe('/app/grades');
		expect(appPath(new URL('https://getskylight.one/faq'))).toBe('/faq');
		expect(appPath(new URL('https://skylightapp.pages.dev/app'))).toBe('/app');
	});
});

describe('siteHref', () => {
	it('points the app subdomain back at the bare domain', () => {
		expect(siteHref('app.getskylight.one', '/')).toBe('https://getskylight.one/');
	});

	it('leaves same-origin hosts alone', () => {
		expect(siteHref('localhost:5173', '/')).toBe('/');
		expect(siteHref('skylight-app.pages.dev', '/faq')).toBe('/faq');
	});
});
