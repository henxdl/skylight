// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { deviceLabel, pushDeviceId, pushDeviceList } from './devices.js';

const UA = {
	chromeAndroid:
		'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
	safariIphone:
		'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
	homeScreenIphone:
		'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
	edgeWindows:
		'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0',
	chromeWindows:
		'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
	firefoxMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.7; rv:132.0) Gecko/20100101 Firefox/132.0',
	safariMac:
		'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
	samsung:
		'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
	chromebook:
		'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
	operaLinux:
		'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36 OPR/115.0.0.0',
	edgeAndroid:
		'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36 EdgA/130.0.0.0'
};

describe('deviceLabel', () => {
	it('names the common phone browsers', () => {
		expect(deviceLabel(UA.chromeAndroid)).toBe('Chrome on Android');
		expect(deviceLabel(UA.safariIphone)).toBe('Safari on iPhone');
		expect(deviceLabel(UA.samsung)).toBe('Samsung Internet on Android');
		expect(deviceLabel(UA.edgeAndroid)).toBe('Edge on Android');
	});

	it('calls a home screen app on iphone safari, its user agent drops the safari token', () => {
		expect(deviceLabel(UA.homeScreenIphone)).toBe('Safari on iPhone');
	});

	it('tells chromium browsers apart even though they all say chrome', () => {
		expect(deviceLabel(UA.edgeWindows)).toBe('Edge on Windows');
		expect(deviceLabel(UA.chromeWindows)).toBe('Chrome on Windows');
		expect(deviceLabel(UA.operaLinux)).toBe('Opera on Linux');
		expect(deviceLabel(UA.chromebook)).toBe('Chrome on ChromeOS');
	});

	it('names desktop firefox and safari on a mac', () => {
		expect(deviceLabel(UA.firefoxMac)).toBe('Firefox on Mac');
		expect(deviceLabel(UA.safariMac)).toBe('Safari on Mac');
	});

	it('falls back to an unknown device for a missing or odd user agent', () => {
		expect(deviceLabel(null)).toBe('Unknown device');
		expect(deviceLabel('')).toBe('Unknown device');
		expect(deviceLabel('curl/8.4.0')).toBe('Unknown device');
		expect(deviceLabel('SomeBot (Windows)')).toBe('Browser on Windows');
	});
});

describe('pushDeviceList', () => {
	const sub = (n: number) => ({
		endpoint: `https://fcm.googleapis.com/fcm/send/dev${n}`,
		label: 'Chrome on Android',
		createdAt: n
	});

	it('marks this device and never hands back an endpoint', async () => {
		const list = await pushDeviceList([sub(1), sub(2)], sub(2).endpoint);
		expect(list.map((d) => d.thisDevice)).toEqual([false, true]);
		expect(JSON.stringify(list)).not.toContain('fcm.googleapis.com');
		expect(list[0]).toMatchObject({ label: 'Chrome on Android', createdAt: 1 });
	});

	it('marks nothing when this browser has no subscription', async () => {
		expect((await pushDeviceList([sub(1)], null))[0]!.thisDevice).toBe(false);
		expect((await pushDeviceList([sub(1)], ''))[0]!.thisDevice).toBe(false);
	});

	it('gives each endpoint a stable, url-safe id', async () => {
		const id = await pushDeviceId(sub(1).endpoint);
		expect(id).toMatch(/^[\w-]{22}$/);
		expect(await pushDeviceId(sub(1).endpoint)).toBe(id);
		expect(await pushDeviceId(sub(2).endpoint)).not.toBe(id);
	});
});
