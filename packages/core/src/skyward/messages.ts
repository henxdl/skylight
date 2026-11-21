// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { Parser } from 'htmlparser2';
import { captureCheckpoint, resumeFrom, type Checkpoint } from '../accounts/checkpoint.js';
import { ClassLinkAdfsProvider, resumeCookies } from './auth/classlink-adfs.js';
import { loadScreen, type ScreenPage } from './browse.js';
import { appUrl, type DistrictConfig } from './districts/types.js';
import { SkywardError } from './errors.js';
import { HttpClient, type FetchLike } from './http/client.js';
import { CookieJar } from './http/cookie-jar.js';
import { parseMessageDetail, parseMessagePage, type MessageDetail, type SkywardMessage } from './parse/messages.js';
import { isSessionLost, type AuthStart, type SkywardCredentials, type SkywardSession } from './session.js';

// listing must never call Details, opening flips unread on the server

interface VueFeatures {
	dataSource: Record<string, unknown> & { typeIdentifier: string; identifierField: string };
	fields: unknown;
	filterType: { typeIdentifier: string };
	pagingType: { typeIdentifier: string };
}

interface VueBrowse {
	hashes: { dataSource: string; fields: string; filterType: string };
	features: VueFeatures;
}

const MESSAGES_SCREEN = '/MessageCenter/Message/MyMessages';
const INBOX_LIST = 'MyMessagesInboxList';

export const MESSAGES_COST = 3;

function skyvueOf(html: string, id: string): string | undefined {
	const at = html.indexOf(`id="${id}"`);
	if (at === -1) return undefined;
	let raw: string | undefined;
	new Parser({
		onopentag(_name, a) {
			if (a.id === id) raw ??= a['data-skyvue'];
		}
	}).write(html.slice(html.lastIndexOf('<', at)));
	return raw;
}

export function readVueBrowse(html: string, id: string): VueBrowse {
	const raw = skyvueOf(html, id);
	if (!raw) throw new SkywardError('parse', `Vue browse "${id}" not found on the page.`, { step: 'vue:config' });
	try {
		const cfg = JSON.parse(raw) as VueBrowse;
		if (cfg.hashes && cfg.features?.dataSource && cfg.features.filterType && cfg.features.pagingType) return cfg;
	} catch (cause) {
		throw new SkywardError('parse', `Vue browse "${id}" config is not JSON.`, { step: 'vue:config', cause });
	}
	throw new SkywardError('parse', `Vue browse "${id}" config is incomplete.`, { step: 'vue:config' });
}

// the hashes sign these exact values, so the json goes back as is
export function buildVueDataForm({ hashes, features: f }: VueBrowse): Record<string, string> {
	return {
		dataSourceType: f.dataSource.typeIdentifier,
		identifierField: f.dataSource.identifierField,
		dataSourceParametersHash: hashes.dataSource,
		dataSourceParameters: JSON.stringify({ ...f.dataSource, searchValue: '' }),
		dataSourceFields: JSON.stringify(f.fields),
		dataSourceFieldsHash: hashes.fields,
		filterTypeIdentifier: f.filterType.typeIdentifier,
		filterType: JSON.stringify(f.filterType),
		filterTypeHash: hashes.filterType,
		pagingTypeIdentifier: f.pagingType.typeIdentifier,
		pagingType: JSON.stringify(f.pagingType),
		pagingPage: 'first',
		pagingIdentifierValue: ''
	};
}

async function getData(http: HttpClient, district: DistrictConfig, page: ScreenPage, form: Record<string, string>): Promise<string> {
	http.beginOperation();
	const url = new URL(appUrl(district, '/SkySys/VueData/GetData/'));
	url.searchParams.set('w', page.w);
	url.searchParams.set('p', page.p);
	const res = await http.request(url, {
		step: 'vue:messages',
		form,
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
			step: 'vue:messages',
			status: res.status
		});
	}
	if (res.status !== 200) {
		throw new SkywardError('protocol', `Message list returned HTTP ${res.status}.`, {
			step: 'vue:messages',
			status: res.status
		});
	}
	return res.body;
}

export async function fetchMessages(http: HttpClient, district: DistrictConfig): Promise<SkywardMessage[]> {
	const page = await loadScreen(http, district, MESSAGES_SCREEN);
	const form = buildVueDataForm(readVueBrowse(page.html, INBOX_LIST));
	return parseMessagePage(await getData(http, district, page, form)).messages;
}

export interface MessageList {
	messages: SkywardMessage[];
	next: string | null;
}

const MAX_LIST_PAGES = 3;
const PAGE_ROWS = 20;

export async function fetchMessageList(http: HttpClient, district: DistrictConfig, after: string | null = null): Promise<MessageList> {
	const page = await loadScreen(http, district, MESSAGES_SCREEN);
	const form = buildVueDataForm(readVueBrowse(page.html, INBOX_LIST));
	const messages: SkywardMessage[] = [];
	let next = after;
	for (let n = 0; n < MAX_LIST_PAGES; n++) {
		const r = parseMessagePage(await getData(http, district, page, next ? { ...form, pagingPage: 'next', pagingIdentifierValue: next } : form));
		messages.push(...r.messages);
		next = r.rows < PAGE_ROWS ? null : r.lastId;
		if (!next) break;
	}
	return { messages, next };
}

export async function fetchMessage(http: HttpClient, district: DistrictConfig, id: string): Promise<MessageDetail> {
	http.beginOperation();
	const step = 'message:details';
	// opening an unread message here marks it read on skyward
	const res = await http.follow(appUrl(district, `/MessageCenter/Message/Details/${id}?renderType=contentOnly`), {
		step,
		method: 'GET',
		xhr: true,
		headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'text/html, */*; q=0.01' }
	});
	if (!new URL(res.url).pathname.endsWith(`/MessageCenter/Message/Details/${id}`)) {
		throw new SkywardError('expired', 'Message details bounced off the session.', { step });
	}
	if (res.status !== 200) throw new SkywardError('protocol', `Message details returned HTTP ${res.status}.`, { step, status: res.status });
	return parseMessageDetail(id, res.body);
}

export interface SessionRun<T> {
	value: T;
	checkpoint: Checkpoint | null;
	minted: boolean;
}

export async function withSession<T>(
	http: HttpClient,
	district: DistrictConfig,
	credentials: SkywardCredentials,
	cp: Checkpoint | null,
	work: () => Promise<T>,
	now: () => number = Date.now
): Promise<SessionRun<T>> {
	const provider = new ClassLinkAdfsProvider(district);
	let start: AuthStart = resumeFrom(cp, credentials, district, now());
	for (let attempt = 0; ; attempt++) {
		let session: SkywardSession | null = null;
		try {
			session = await provider.authenticate(start, http);
			const value = await work();
			const minted = !(start.from === 'skyward' && session === start.session);
			return { value, minted, checkpoint: captureCheckpoint(http, district, session, minted, cp, now()) };
		} catch (e) {
			if (attempt > 0 || !session || !isSessionLost(e)) throw e;
			const cl = resumeCookies(http.jar.toJSON(), district).classlink;
			start = cl.some((c) => c.name === 'clsession')
				? { from: 'classlink', cookies: cl, credentials }
				: resumeFrom(cp && { ...cp, skyward: null }, credentials, district, now());
		}
	}
}

export interface AttachmentFile {
	body: ReadableStream<Uint8Array> | null;
	name: string | null;
}

function dispositionName(v: string | null): string | null {
	if (!v) return null;
	const star = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(v)?.[1];
	if (star) {
		try {
			return decodeURIComponent(star.trim());
		} catch {
			/* malformed: the plain filename below still works */
		}
	}
	return /filename\s*=\s*"?([^";]+)"?/i.exec(v)?.[1]?.trim() ?? null;
}

export function safeFilename(name: string | null, fallback = 'attachment'): string {
	const base = (name ?? '').split(/[\\/]/).at(-1) ?? '';
	const clean = [...base].filter((c) => c >= ' ' && c.charCodeAt(0) !== 127 && c !== '"').join('').trim().slice(-120);
	return clean && !/^\.+$/.test(clean) ? clean : fallback;
}

// HttpClient reads whole bodies, so the last hop is held and piped
export async function fetchAttachment(
	district: DistrictConfig,
	credentials: SkywardCredentials,
	cp: Checkpoint | null,
	id: string,
	options: { fetch?: FetchLike; now?: () => number } = {}
): Promise<SessionRun<AttachmentFile>> {
	const inner = options.fetch ?? globalThis.fetch.bind(globalThis);
	let hold = false;
	let held = null as Response | null;
	const http = new HttpClient({
		jar: new CookieJar(),
		fetch: async (url, init) => {
			if (!hold) return inner(url, init);
			// the client's abort timer would cut a slow download short
			const { signal: _signal, ...rest } = init;
			held = await inner(url, rest);
			return new Response(null, { status: 204 });
		}
	});
	const step = 'message:attachment';
	return withSession(
		http,
		district,
		credentials,
		cp,
		async () => {
			http.beginOperation();
			const url = new URL(appUrl(district, `/MessageCenter/MessageMaster/AttachmentDownloadMediaMyMessages/${id}`));
			const res = await http.request(url, { step });
			if (res.status === 401) throw new SkywardError('expired', 'Attachment needs a session.', { step, status: 401 });
			if (!res.location) throw new SkywardError('protocol', `Attachment returned HTTP ${res.status}.`, { step, status: res.status });
			// the cookies must only follow to skyward's own host
			const to = new URL(res.location);
			if (to.origin !== url.origin || !to.searchParams.has('mediaVerificationToken')) {
				throw new SkywardError('expired', 'Attachment bounced off the session.', { step });
			}
			hold = true;
			await http.request(to, { step: `${step}:file` }).finally(() => (hold = false));
			if (held?.status !== 200) {
				await held?.body?.cancel().catch(() => {});
				throw new SkywardError('protocol', `Attachment file returned HTTP ${held?.status}.`, { step });
			}
			return { body: held.body, name: dispositionName(held.headers.get('content-disposition')) };
		},
		options.now
	);
}
