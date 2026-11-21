// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { appUrl, type DistrictConfig } from './districts/types.js';
import { SkywardError } from './errors.js';
import type { HttpClient } from './http/client.js';
import { parseJsLiteral, type JsValue } from './parse/js-literal.js';

// grabs data grids ("browses") off qmlativ screens: load the screen for a w/p pair + a config
// per grid, then post that config to GetBrowse for the table html

export type BrowseConfig = Record<string, JsValue>;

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

export function findBrowseKeys(html: string): string[] {
	const keys = new Set<string>();
	for (const m of html.matchAll(/skyward\.browse\.browseList\['([^']+)'\]\s*=/g)) keys.add(m[1]!);
	return [...keys];
}

export function extractBrowseConfig(html: string, key: string): BrowseConfig {
	const marker = `skyward.browse.browseList['${key}']`;
	const at = html.indexOf(marker);
	if (at === -1) {
		throw new SkywardError('parse', `Browse config "${key}" not found on the page.`, {
			step: 'browse:config'
		});
	}
	const eq = html.indexOf('=', at + marker.length);
	const { value } = parseJsLiteral(html, eq + 1);
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		throw new SkywardError('parse', `Browse config "${key}" is not an object.`, { step: 'browse:config' });
	}
	return value as BrowseConfig;
}

const HEAD_FIELDS: ReadonlyArray<readonly [string, string, string]> = [
	['pageModule', 'pageModule', ''],
	['pageObject', 'pageObject', ''],
	['pageScreen', 'pageScreen', ''],
	['pageTab', 'pageTab', ''],
	['routeModule', 'routeModule', ''],
	['routeObject', 'routeObject', ''],
	['dataModule', 'dataModule', ''],
	['dataObject', 'dataObject', ''],
	['browseName', 'browseName', ''],
	['hideIfEmpty', 'hideIfEmpty', 'false'],
	['selectMode', 'selectMode', 'false']
];

const TAIL_FIELDS: ReadonlyArray<readonly [string, string, string]> = [
	['displayName', 'displayName', ''],
	['dynamicHeight', 'dynamicHeight', 'true'],
	['hideBrowseControl', 'hideBrowseControl', 'true'],
	['hideSelectListTotals', 'hideSelectListTotals', 'false'],
	['rowsPerPageCap', 'rowsPerPageCap', ''],
	['renderSearchBox', 'renderSearchBox', 'false'],
	['getBrowseSearchMode', 'getBrowseSearchMode', 'Always'],
	['hasCollapseExpandButton', 'hasCollapseExpandButton', 'false'],
	['requestDataHash', 'requestDataHash', ''],
	['disableRowHighlighting', 'disableRowHighlighting', 'true'],
	['preventColumnResize', 'preventColumnResize', 'true'],
	['preventColumnSort', 'preventColumnSort', 'true'],
	['renderLeftControls', 'renderLeftControls', 'true'],
	['renderViewButton', 'renderViewButton', 'false'],
	['renderFilterButton', 'renderFilterButton', 'false'],
	['renderLiveTileAddButton', 'renderLiveTileAddButton', 'true'],
	['renderChartTileAddButton', 'renderChartTileAddButton', 'true'],
	['renderRowsPerPageOption', 'renderRowsPerPageOption', 'false'],
	['hideReportsFromRelatedScreen', 'hideReportsFromRelatedScreen', 'false'],
	['renderDesignReportButton', 'renderDesignReportButton', 'true'],
	['hideMoreMenuArea', 'hideMoreMenuArea', 'true'],
	['renderSortableHeader', 'renderSortableHeader', 'false'],
	['renderHeaderSettings', 'renderHeaderSettings', 'false'],
	['detailsPanelType', 'detailsPanelType', 'Cell']
];

// requestDataHash / queryParameterDataHash are server-issued, copied verbatim, not recomputed
export function buildBrowseForm(
	cfg: BrowseConfig,
	key: string,
	now: number = Date.now()
): Record<string, string> {
	const s = (name: string, dflt: string): string => {
		const v = cfg[name];
		return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? String(v) : dflt;
	};
	const json = (name: string): string => JSON.stringify(cfg[name] ?? {});

	const form: Record<string, string> = {};
	for (const [f, c, d] of HEAD_FIELDS) form[f] = s(c, d);
	form.browseId = key;
	form.isCodeEel = 'false';
	form.queryParameterData = json('queryParameterData');
	form.queryParameterDataHash = s('queryParameterDataHash', '');
	form.timestamp = String(now);
	form.readNoLock = 'false';
	form.performSearch = 'true';
	for (const [f, c, d] of TAIL_FIELDS) form[f] = s(c, d);
	form.identifyingFieldsAndValues = '';
	form.identityFieldValuesOfTopRecord = '';
	form.seekText = '';
	form.renderQuickFilter = s('renderQuickFilter', 'false');
	form.headerNumber = s('headerNumber', '3');
	form.forceSingleThread = s('forceSingleThread', 'false');
	form.isRelatedBrowse = s('isRelatedBrowse', 'false');
	form.dynamicFilterValues = json('dynamicFilterValues');
	form.dynamicFilterHashes = json('dynamicFilterHashes');
	form.postData = json('data');
	form.browseType = s('browseType', 'Default');
	form.returnSearchCondition = 'false';
	form.hidePreviewDetailsButton = s('hidePreviewDetailsButton', 'true');
	return form;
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

export async function fetchBrowse(
	http: HttpClient,
	district: DistrictConfig,
	page: ScreenPage,
	key: string
): Promise<string> {
	http.beginOperation();
	const cfg = extractBrowseConfig(page.html, key);
	const routeModule = typeof cfg.routeModule === 'string' ? cfg.routeModule : '';
	const routeObject = typeof cfg.routeObject === 'string' ? cfg.routeObject : '';
	if (!routeModule || !routeObject) {
		throw new SkywardError('parse', `Browse "${key}" has no route.`, { step: 'browse:config' });
	}

	const url = new URL(appUrl(district, `/${routeModule}/${routeObject}/GetBrowse`));
	url.searchParams.set('w', page.w);
	url.searchParams.set('p', page.p);

	const res = await http.request(url, {
		step: `browse:${key}`,
		form: buildBrowseForm(cfg, key),
		referer: page.url,
		xhr: true,
		headers: {
			'X-CSRF-TOKEN': page.sessionGuidHash,
			'X-Requested-With': 'XMLHttpRequest',
			Accept: 'application/json, text/javascript, */*; q=0.01'
		}
	});
	if (res.status === 401 || res.status === 403) {
		throw new SkywardError('expired', 'Skyward rejected the request (session or page state changed).', {
			step: `browse:${key}`,
			status: res.status
		});
	}
	if (res.status !== 200) {
		throw new SkywardError('protocol', `GetBrowse "${key}" returned HTTP ${res.status}.`, {
			step: `browse:${key}`,
			status: res.status
		});
	}
	let parsed: { html?: unknown };
	try {
		parsed = JSON.parse(res.body) as { html?: unknown };
	} catch (cause) {
		throw new SkywardError('parse', `GetBrowse "${key}" did not return JSON.`, {
			step: `browse:${key}`,
			cause
		});
	}
	if (typeof parsed.html !== 'string') {
		throw new SkywardError('parse', `GetBrowse "${key}" reply has no html field.`, {
			step: `browse:${key}`
		});
	}
	return parsed.html;
}

// skyward 302s panel requests for host normalisation, but follow() drops xhr headers on
// redirect, so the hops are chased by hand here instead
export async function fetchPanel(
	http: HttpClient,
	district: DistrictConfig,
	page: ScreenPage,
	path: string,
	form: Record<string, string>,
	query: Record<string, string> = {}
): Promise<string> {
	http.beginOperation();
	const url = new URL(appUrl(district, path));
	for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
	url.searchParams.set('w', page.w);
	url.searchParams.set('p', page.p);

	const headers = {
		'X-CSRF-TOKEN': page.sessionGuidHash,
		'X-Requested-With': 'XMLHttpRequest',
		Accept: 'text/html, */*; q=0.01'
	};
	let res = await http.request(url, { step: `panel:${path}`, form, referer: page.url, xhr: true, headers });
	for (let hops = 0; res.location && hops < 3; hops++) {
		res = await http.request(res.location, { step: `panel:${path}:redirect`, referer: page.url, xhr: true, headers });
	}
	if (res.status === 401 || res.status === 403) {
		throw new SkywardError('expired', 'Skyward rejected the request (session or page state changed).', {
			step: `panel:${path}`,
			status: res.status
		});
	}
	if (res.status !== 200) {
		throw new SkywardError('protocol', `Panel ${path} returned HTTP ${res.status}.`, {
			step: `panel:${path}`,
			status: res.status
		});
	}
	return res.body;
}
