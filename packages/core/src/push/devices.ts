// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// a user's push subscriptions as a device list, without handing the endpoints back
import { toB64Url, utf8 } from '../crypto/bytes.js';

export interface PushDevice {
	id: string;
	label: string;
	createdAt: number;
	thisDevice: boolean;
}

export const UNKNOWN_DEVICE = 'Unknown device';

// first match wins, so the browsers that also say Chrome or Safari come first
const BROWSERS: ReadonlyArray<[RegExp, string]> = [
	[/\bEdg(e|A|iOS)?\//, 'Edge'],
	[/\b(OPR|OPT|Opera)\//, 'Opera'],
	[/\bSamsungBrowser\//, 'Samsung Internet'],
	[/\b(Firefox|FxiOS)\//, 'Firefox'],
	[/\b(Chrome|CriOS|Chromium)\//, 'Chrome'],
	[/\bAppleWebKit\//, 'Safari']
];

const SYSTEMS: ReadonlyArray<[RegExp, string]> = [
	[/\bAndroid\b/, 'Android'],
	[/\biPhone\b/, 'iPhone'],
	[/\biPad\b/, 'iPad'],
	[/\bCrOS\b/, 'ChromeOS'],
	[/\bWindows\b/, 'Windows'],
	[/\bMacintosh\b/, 'Mac'],
	[/\bLinux\b/, 'Linux']
];

const pick = (ua: string, tbl: ReadonlyArray<[RegExp, string]>): string | null =>
	tbl.find(([re]) => re.test(ua))?.[1] ?? null;

export function deviceLabel(ua: string | null | undefined): string {
	if (!ua) return UNKNOWN_DEVICE;
	const os = pick(ua, SYSTEMS);
	const br = pick(ua, BROWSERS);
	if (br && os) return `${br} on ${os}`;
	return br ?? (os ? `Browser on ${os}` : UNKNOWN_DEVICE);
}

// the endpoint is a capability, the client only ever sees this hash of it
export async function pushDeviceId(endpoint: string): Promise<string> {
	const h = new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(endpoint)));
	return toB64Url(h.subarray(0, 16));
}

export async function pushDeviceList(
	subs: readonly { endpoint: string; label: string; createdAt: number }[],
	endpoint: string | null
): Promise<PushDevice[]> {
	const out: PushDevice[] = [];
	for (const s of subs) {
		out.push({
			id: await pushDeviceId(s.endpoint),
			label: s.label,
			createdAt: s.createdAt,
			thisDevice: !!endpoint && s.endpoint === endpoint
		});
	}
	return out;
}
