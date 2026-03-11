import { appUrl, type DistrictConfig } from './districts/types.js';
import { SkywardError } from './errors.js';
import type { HttpClient } from './http/client.js';

// grabs data grids ("browses") off qmlativ screens: load the screen for a w/p pair + a config
// per grid, then post that config to GetBrowse for the table html


export interface ScreenPage {
	url: string;
	html: string;
	// w = window id, stable per tab. p = page-load id, rotates on every nav
	w: string;
	p: string;
	sessionGuidHash: string;
}

export function readSessionGuidHash(html: string): string {
	const m = /sessionGuidHash["']?\s*[:=]\s*["']([^"']+)["']/.exec(html);
	if (!m?.[1]) {
		throw new SkywardError('parse', 'sessionGuidHash not found on the page.', { step: 'browse:page' });
	}
	return m[1];
}






export async function loadScreen(
	http: HttpClient,
	district: DistrictConfig,
	path: string
): Promise<ScreenPage> {
	http.beginOperation();
	const res = await http.follow(appUrl(district, path), {
		step: `screen:${path}`,
		method: 'POST'
	});
	if (res.status !== 200) {
		throw new SkywardError('protocol', `Loading ${path} returned HTTP ${res.status}.`, {
			step: `screen:${path}`,
			status: res.status
		});
	}
	const q = new URL(res.url).searchParams;
	const w = q.get('w');
	const p = q.get('p');
	if (!w || !p) {
		throw new SkywardError('expired', `Screen ${path} did not load (no w/p on ${res.url}).`, {
			step: `screen:${path}`
		});
	}
	return { url: res.url, html: res.body, w, p, sessionGuidHash: readSessionGuidHash(res.body) };
}


