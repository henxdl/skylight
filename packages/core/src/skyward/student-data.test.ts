// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { PLANO_ISD } from './districts/plano.js';
import { HttpClient } from './http/client.js';
import { CookieJar } from './http/cookie-jar.js';
import { fetchProfilePhoto } from './student-data.js';

const SMALL_PATH =
	'/PlanoISDTXSky/SkySys/Media/DownloadSmallThumbnail/1234567?mediaVerificationToken=ABCDEF01';

const png = (byte: number, length: number) => new Uint8Array(length).fill(byte);
const image = (bytes: Uint8Array<ArrayBuffer>) => new Response(bytes, { headers: { 'content-type': 'image/jpeg' } });

function fake(routes: Record<string, () => Response>) {
	const asked: string[] = [];
	const fetchLike = (async (input: string | URL) => {
		const url = new URL(String(input));
		asked.push(url.pathname);
		const route = routes[url.pathname];
		return route ? route() : new Response('not found', { status: 404 });
	}) as typeof fetch;
	return { asked, http: new HttpClient({ jar: new CookieJar(), fetch: fetchLike }) };
}

const LARGE = '/PlanoISDTXSky/SkySys/Media/DownloadLargeThumbnail/1234567';
const SMALL = '/PlanoISDTXSky/SkySys/Media/DownloadSmallThumbnail/1234567';

describe('fetchProfilePhoto', () => {
	it('asks Skyward for the large thumbnail, not the header one', async () => {
		const { asked, http } = fake({ [LARGE]: () => image(png(1, 64)) });
		const photo = await fetchProfilePhoto(http, PLANO_ISD, SMALL_PATH);
		expect(asked).toEqual([LARGE]);
		expect(photo).toBe(`data:image/jpeg;base64,${btoa('\x01'.repeat(64))}`);
	});

	it('keeps the token and the rest of the query intact', async () => {
		let query = '';
		const fetchLike = (async (input: string | URL) => {
			query = new URL(String(input)).search;
			return image(png(2, 8));
		}) as typeof fetch;
		const http = new HttpClient({ jar: new CookieJar(), fetch: fetchLike });
		await fetchProfilePhoto(http, PLANO_ISD, SMALL_PATH.replace('?', '?x=1&amp;'));
		expect(query).toBe('?x=1&mediaVerificationToken=ABCDEF01');
	});

	it('falls back to the header thumbnail when the large one is missing', async () => {
		const { asked, http } = fake({
			[LARGE]: () => new Response('gone', { status: 404 }),
			[SMALL]: () => image(png(3, 16))
		});
		const photo = await fetchProfilePhoto(http, PLANO_ISD, SMALL_PATH);
		expect(asked).toEqual([LARGE, SMALL]);
		expect(photo).toBe(`data:image/jpeg;base64,${btoa('\x03'.repeat(16))}`);
	});

	it('falls back when the large one answers with a page instead of an image', async () => {
		const { asked, http } = fake({
			[LARGE]: () => new Response('<html>Sign in</html>', { headers: { 'content-type': 'text/html' } }),
			[SMALL]: () => image(png(4, 16))
		});
		expect(await fetchProfilePhoto(http, PLANO_ISD, SMALL_PATH)).toContain('data:image/jpeg;base64,');
		expect(asked).toEqual([LARGE, SMALL]);
	});

	it('falls back when the large one is too heavy to inline', async () => {
		const { asked, http } = fake({
			[LARGE]: () => image(png(5, 120 * 1024)),
			[SMALL]: () => image(png(6, 16))
		});
		const photo = await fetchProfilePhoto(http, PLANO_ISD, SMALL_PATH);
		expect(asked).toEqual([LARGE, SMALL]);
		expect(photo).toBe(`data:image/jpeg;base64,${btoa('\x06'.repeat(16))}`);
	});

	it('is null when neither variant can be read', async () => {
		const { http } = fake({});
		expect(await fetchProfilePhoto(http, PLANO_ISD, SMALL_PATH)).toBeNull();
	});

	it('spends one request on a path it does not recognise', async () => {
		const other = '/PlanoISDTXSky/SkySys/Media/DownloadMedia/99?mediaVerificationToken=A';
		const { asked, http } = fake({ '/PlanoISDTXSky/SkySys/Media/DownloadMedia/99': () => image(png(7, 8)) });
		expect(await fetchProfilePhoto(http, PLANO_ISD, other)).toContain('data:image/jpeg;base64,');
		expect(asked).toEqual(['/PlanoISDTXSky/SkySys/Media/DownloadMedia/99']);
	});
});
