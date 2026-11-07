// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// rows and messages stay in tab memory, never browser storage
import type { BodyBlock, BodyRun, MessageAttachment, MessageDetail, MessageList, SkywardMessage } from '@skylight/core';
import { demoInbox, demoMessage } from './demo';
import { ApiError, apiCall, app } from './state.svelte';

export type { MessageList };

const FRESH_MS = 5 * 60 * 1000;
const MAX_OPENED = 40;
const DEMO_DELAY_MS = 450;
const MAX_LINK = 44;
const LONG_LINE = 60;
// word pastes leave zero width spaces in spacers
const BLANK = /^(?:\s|\u200b|\u200c|\u200d)*$/;
const FOLDS: ReadonlyArray<RegExp> = [
	/^on\b.{4,160}\bwrote:\s*$/is,
	/^-{2,}\s*(original|forwarded) message\s*-{2,}/i,
	/^from:\s.+\n\s*(sent|date):/i,
	/^(--|_{5,})\s*(\n|$)/, // RFC 3676 signature line, outlook's reply bar
	/^sent from my \w+/i,
	/^(confidentiality (notice|statement)|this (e-?mail|message)\b.{0,200}\b(confidential|intended (only )?for))/is
];

export class InboxSignedOut extends Error {}

export interface TidyBody {
	main: BodyBlock[];
	rest: BodyBlock[];
}

export interface InboxCache {
	rows: SkywardMessage[];
	next: string | null;
	at: number;
}

const opened = new Map<string, MessageDetail>();
let list: InboxCache | null = null;
let owner: string | null = null;
// two calls on a dead session would kill each other's login
let line: Promise<unknown> = Promise.resolve();

const whoami = (): string => (app.demo ? 'demo' : (app.account?.username ?? app.lastUsername));

function checkOwner(): void {
	const me = whoami();
	if (me === owner) return;
	owner = me;
	list = null;
	opened.clear();
}

function source(): Record<string, unknown> {
	const { creds, resume } = app.inboxAuth();
	if (!app.serverMode && !creds) throw new InboxSignedOut();
	return { ...(app.serverMode ? { useStored: true, ...(creds ?? {}) } : creds), ...(resume ? { resume } : {}) };
}

// another screen mid-sync can void the sync's page id
async function syncDone(): Promise<void> {
	for (let i = 0; app.syncing && i < 150; i++) await new Promise((go) => setTimeout(go, 400));
}

function inLine<T>(fn: () => Promise<T>): Promise<T> {
	const run = line.then(syncDone).then(fn);
	line = run.catch(() => {});
	return run;
}

const sleep = (n: number): Promise<void> => new Promise((go) => setTimeout(go, n));

export function cachedList(): InboxCache | null {
	checkOwner();
	return list;
}

export const isFresh = (c: InboxCache): boolean => Date.now() - c.at < FRESH_MS;

export const cachedMessage = (id: string): MessageDetail | null => {
	checkOwner();
	return opened.get(id) ?? null;
};

export async function loadRows(after: string | null = null): Promise<InboxCache> {
	checkOwner();
	if (app.demo) return (list = { rows: demoInbox(app.snapshot?.messages ?? []), next: null, at: Date.now() });
	const r = await inLine(() => apiCall<MessageList & { resume: string | null }>('POST', '/app/api/inbox', { ...source(), ...(after ? { after } : {}) }));
	if (r.resume) app.setResume(r.resume);
	const known = after && list ? list.rows : [];
	const have = new Set(known.map((m) => m.id));
	return (list = { rows: [...known, ...r.messages.filter((m) => !have.has(m.id))], next: r.next, at: Date.now() });
}

export const plainName = (from: string): string => from.replace(/^(mrs?|ms|miss|mx|dr|coach|prof)\.?\s+/i, '');

// from the href so the text can't claim another host
export function linkLabel(text: string, href: string): string {
	if (!/^(https?:\/\/|www\.)/i.test(text.trim())) return text;
	try {
		const u = new URL(href);
		const s = u.host.replace(/^www\./, '') + (u.pathname === '/' ? '' : u.pathname);
		return s.length > MAX_LINK ? `${s.slice(0, MAX_LINK - 1)}…` : s;
	} catch {
		return text;
	}
}

const blockText = (b: BodyBlock): string => (b.t === 'p' || b.t === 'h' ? b.runs.map((r) => r.text).join('') : '');

// skyward folds blank lines, so long lines were paragraphs
function splitLines(runs: readonly BodyRun[]): BodyBlock[] {
	if (!runs.some((r) => r.text.includes('\n'))) return [{ t: 'p', runs: [...runs] }];
	const lines: BodyRun[][] = [[]];
	for (const r of runs) {
		r.text.split('\n').forEach((text, i) => {
			if (i) lines.push([]);
			if (text) lines.at(-1)!.push({ ...r, text });
		});
	}
	const out: BodyBlock[] = [];
	let cur: BodyRun[] = [];
	let prev = 0;
	for (const l of lines) {
		if (!l.length) continue;
		const n = l.reduce((sum, r) => sum + r.text.length, 0);
		if (cur.length && prev < LONG_LINE && n < LONG_LINE) {
			cur.at(-1)!.text += '\n';
			cur.push(...l);
		} else {
			if (cur.length) out.push({ t: 'p', runs: cur });
			cur = [...l];
		}
		prev = n;
	}
	if (cur.length) out.push({ t: 'p', runs: cur });
	return out;
}

function clean(blocks: readonly BodyBlock[]): BodyBlock[] {
	const out: BodyBlock[] = [];
	for (const b of blocks) {
		if (b.t === 'hr') {
			if (out.length && out.at(-1)!.t !== 'hr') out.push(b);
		} else if (b.t === 'quote') {
			const inner = clean(b.blocks);
			if (inner.length) out.push({ t: 'quote', blocks: inner });
		} else if (b.t === 'ul' || b.t === 'ol') {
			const items = b.items.map(clean).filter((it) => it.length);
			if (items.length) out.push({ t: b.t, items });
		} else if (!BLANK.test(blockText(b))) {
			if (b.t === 'p') out.push(...splitLines(b.runs));
			else out.push(b);
		}
	}
	while (out.at(-1)?.t === 'hr') out.pop();
	return out;
}

export function tidyBody(blocks: readonly BodyBlock[]): TidyBody {
	const all = clean(blocks);
	const cut = all.findIndex((b, i) => {
		const txt = blockText(b);
		return i > 0 && FOLDS.some((re) => re.test(txt));
	});
	if (cut === -1) return { main: all, rest: [] };
	return { main: clean(all.slice(0, cut)), rest: all.slice(cut) };
}

export async function openMessage(id: string, gone?: () => boolean): Promise<MessageDetail> {
	checkOwner();
	const hit = opened.get(id);
	if (hit) return hit;
	let m: MessageDetail;
	if (app.demo) {
		await sleep(DEMO_DELAY_MS);
		const d = demoMessage(id, app.snapshot?.messages ?? []);
		if (!d) throw new Error('That message is gone.');
		m = d;
	} else {
		const r = await inLine(() => {
			if (gone?.()) throw new Error('Passed over.');
			return apiCall<{ message: MessageDetail; resume: string | null }>('POST', '/app/api/inbox/message', { ...source(), id });
		});
		if (r.resume) app.setResume(r.resume);
		m = r.message;
	}
	if (opened.size >= MAX_OPENED) opened.delete(opened.keys().next().value!);
	opened.set(id, m);
	const row = list?.rows.find((x) => x.id === id);
	if (row) row.read = true;
	return m;
}

function save(blob: Blob, name: string): void {
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = name;
	a.click();
	// a revoke in the same tick can cancel the download
	setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function downloadAttachment(att: MessageAttachment): Promise<void> {
	if (app.demo) {
		await sleep(DEMO_DELAY_MS);
		save(new Blob(['A made-up attachment for the Skylight demo.\n'], { type: 'text/plain' }), `${att.name}.txt`);
		return;
	}
	const res = await inLine(() =>
		fetch('/app/api/inbox/attachment', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ ...source(), id: att.id })
		})
	);
	if (!res.ok) {
		const err = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
		throw new ApiError(err.error ?? `Request failed (HTTP ${res.status}).`, res.status, err.code);
	}
	const resume = res.headers.get('x-skylight-resume');
	if (resume) app.setResume(resume);
	save(await res.blob(), att.name);
}
