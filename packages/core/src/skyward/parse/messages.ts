// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { Parser } from 'htmlparser2';
import { SkywardError } from '../errors.js';

export interface SkywardMessage {
	id: string;
	from: string;
	subject: string;
	// about 125 characters then '...', never render it as html
	preview: string;
	// the district's local time, skyward sends no zone
	at: string | null;
	read: boolean;
	highPriority: boolean;
	hasAttachments: boolean;
}

export interface MessagePage {
	messages: SkywardMessage[];
	lastId: string | null;
	rows: number;
}

// reduced to data so nothing upstream can reach the page as html
export interface BodyRun {
	text: string;
	b?: true;
	i?: true;
	u?: true;
	href?: string;
}

export type BodyBlock =
	| { t: 'p' | 'h'; runs: BodyRun[] }
	| { t: 'ul' | 'ol'; items: BodyBlock[][] }
	| { t: 'quote'; blocks: BodyBlock[] }
	| { t: 'hr' };

export interface MessageBody {
	blocks: BodyBlock[];
	images: number;
}

export interface MessageAttachment {
	id: string;
	name: string;
	size: string | null;
}

export interface MessageDetail extends MessageBody {
	id: string;
	subject: string;
	from: string;
	to: string;
	cc: string;
	at: string | null;
	attachments: MessageAttachment[];
	read: boolean;
}

type Col = Record<string, unknown>;

interface Reader {
	next(): unknown;
}

// $nullable is run lengths: nulls, values, nulls, ...
const nullMask = (runs: readonly number[]): boolean[] =>
	runs.flatMap((n, i) => new Array<boolean>(n).fill(i % 2 === 0));

function columnReader(spec: Col): Reader {
	const nulls = Array.isArray(spec.$nullable) ? nullMask(spec.$nullable as number[]).values() : null;
	const repeat = Array.isArray(spec.$repeat) ? (spec.$repeat as number[]).values() : null;
	const fields = new Map<string, Reader>();
	for (const [k, v] of Object.entries(spec)) {
		if (k === '$nullable' || k === '$repeat') continue;
		if (Array.isArray(v)) {
			const it = v.values();
			fields.set(k, { next: () => it.next().value as unknown });
		} else if (v && typeof v === 'object') fields.set(k, columnReader(v as Col));
	}
	const row = (): Col | null => {
		if (nulls?.next().value === true) return null;
		const out = Object.create(null) as Col;
		for (const [k, r] of fields) out[k] = nulls?.next().value === true ? null : r.next();
		return out;
	};
	return {
		next: () => {
			if (!repeat) return row();
			const n = repeat.next().value ?? 0;
			return Array.from({ length: n }, row);
		}
	};
}

// VueData sends columns: one array per field, a null takes no slot
export function expandVueData(reply: Col): unknown {
	return columnReader(reply).next();
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

function parseTime(v: unknown): string | null {
	// 6 or 7 fraction digits don't parse the same in every browser
	return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.exec(str(v))?.[0] ?? null;
}

export function parseMessagePage(body: string): MessagePage {
	let reply: unknown;
	try {
		reply = JSON.parse(body);
	} catch (cause) {
		throw new SkywardError('parse', 'Message list did not return JSON.', { step: 'parse:messages', cause });
	}
	if (!reply || typeof reply !== 'object' || Array.isArray(reply)) {
		throw new SkywardError('parse', 'Message list reply is not an object.', { step: 'parse:messages' });
	}
	const rows = (expandVueData(reply as Col) as { values?: unknown } | null)?.values ?? [];
	if (!Array.isArray(rows)) {
		throw new SkywardError('parse', 'Message list has no rows.', { step: 'parse:messages' });
	}

	const messages: SkywardMessage[] = [];
	for (const r of rows as (Col | null)[]) {
		if (r?.MessageID == null || r.IsHidden === true) continue;
		messages.push({
			id: String(r.MessageID),
			from: str(r.From).trim(),
			subject: str(r.Subject).trim(),
			preview: str(r.TruncatedContent).trim(),
			at: parseTime(r.CreatedTime),
			// no flag, no unread dot, a false alarm is worse than a missed one
			read: r.IsRead !== false,
			highPriority: r.IsHighPriority === true,
			hasAttachments: r.HasAttachments === true
		});
	}
	const last = (rows as (Col | null)[]).at(-1)?.MessageID;
	return { messages, lastId: last == null ? null : String(last), rows: rows.length };
}

export const parseMessages = (body: string): SkywardMessage[] => parseMessagePage(body).messages;

export function parseUnreadBadge(html: string): number | null {
	const at = html.indexOf('id="MessageNotificationContainer"');
	if (at === -1) return null;
	const m = /\bdata-count="(\d+)"/.exec(html.slice(at, at + 400));
	return m ? Number(m[1]) : null;
}

const DROP = new Set(['head', 'title', 'script', 'style', 'iframe', 'frame', 'object', 'embed', 'applet', 'svg', 'math', 'template', 'noscript', 'textarea', 'select', 'audio', 'video', 'canvas']);
const BREAKS = new Set(['p', 'div', 'section', 'article', 'header', 'footer', 'center', 'table', 'tr', 'pre', 'address', 'dl', 'dt', 'dd']);
const HEADINGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const MARKS = new Map<string, 'b' | 'i' | 'u'>([['b', 'b'], ['strong', 'b'], ['i', 'i'], ['em', 'i'], ['u', 'u']]);
const LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

// staff-pasted word html can nest absurdly, the reader recurses
const MAX_DEPTH = 6;
const MAX_RUNS = 4000;
const MAX_CHARS = 200_000;

export function safeHref(v: string | undefined): string | null {
	try {
		const u = new URL((v ?? '').trim());
		return LINK_PROTOCOLS.has(u.protocol) ? u.href : null;
	} catch {
		return null;
	}
}

interface Frame {
	tag: string;
	blocks: BodyBlock[];
	items: BodyBlock[][];
}

const sameMarks = (a: BodyRun, b: BodyRun): boolean => a.b === b.b && a.i === b.i && a.u === b.u && a.href === b.href;

function bodyMarkup(html: string): string {
	const open = /<body\b[^>]*>/i.exec(html);
	if (!open) return html;
	const from = open.index + open[0].length;
	const to = html.toLowerCase().lastIndexOf('</body');
	const inner = html.slice(from, to === -1 ? undefined : to);
	return /<(p|div|br|li|tr|h[1-6])\b/i.test(inner) ? inner : inner.trim().replace(/\r?\n/g, '<br>');
}

// an allowlist, unknown tags vanish but keep their text
export function parseMessageBody(html: string): MessageBody {
	const root: Frame = { tag: 'root', blocks: [], items: [] };
	const frames: Frame[] = [root];
	const top = (): Frame => frames.at(-1)!;
	const marks = { b: 0, i: 0, u: 0 };
	const hrefs: (string | null)[] = [];
	let runs: BodyRun[] = [];
	let kind: 'p' | 'h' = 'p';
	let dropping = 0;
	let over = 0;
	let images = 0;
	let chars = 0;
	let total = 0;

	const endPara = (): void => {
		const last = runs.at(-1);
		if (last) last.text = last.text.trimEnd();
		if (last && !last.text) runs.pop();
		if (runs.length) top().blocks.push({ t: kind, runs });
		runs = [];
		kind = 'p';
	};
	const add = (text: string): void => {
		if (total >= MAX_RUNS || chars >= MAX_CHARS) return;
		const prev = runs.at(-1);
		const clean = prev && !prev.text.endsWith('\n') ? text : text.trimStart();
		if (!clean) return;
		const href = hrefs.at(-1);
		const run: BodyRun = {
			text: clean,
			...(marks.b ? { b: true as const } : {}),
			...(marks.i ? { i: true as const } : {}),
			...(marks.u ? { u: true as const } : {}),
			...(href ? { href } : {})
		};
		chars += clean.length;
		if (prev && sameMarks(prev, run)) {
			prev.text += clean;
			return;
		}
		total++;
		runs.push(run);
	};
	const pop = (): void => {
		endPara();
		const f = frames.pop()!;
		const parent = top();
		if (f.tag === 'li') {
			if (f.blocks.length) parent.items.push(f.blocks);
			return;
		}
		const quote = f.tag === 'blockquote';
		if (quote ? !f.blocks.length : !f.items.length) return;
		const block: BodyBlock = quote ? { t: 'quote', blocks: f.blocks } : { t: f.tag as 'ul' | 'ol', items: f.items };
		if (parent.tag === 'ul' || parent.tag === 'ol') parent.items.push([block]);
		else parent.blocks.push(block);
	};

	const parser = new Parser({
		onopentag(name, a) {
			if (dropping) {
				dropping++;
				return;
			}
			const mark = MARKS.get(name);
			if (DROP.has(name)) dropping = 1;
			else if (name === 'br') {
				if (runs.length) add('\n');
			} else if (name === 'hr') {
				endPara();
				top().blocks.push({ t: 'hr' });
			} else if (name === 'img') {
				if (a.src) images++;
			} else if (mark) marks[mark]++;
			else if (name === 'a') hrefs.push(safeHref(a.href));
			else if (name === 'td' || name === 'th') {
				if (runs.length) add(' ');
			} else if (HEADINGS.has(name)) {
				endPara();
				kind = 'h';
			} else if (BREAKS.has(name)) endPara();
			else if (name === 'ul' || name === 'ol' || name === 'blockquote') {
				endPara();
				if (frames.length >= MAX_DEPTH) over++;
				else frames.push({ tag: name, blocks: [], items: [] });
			} else if (name === 'li') {
				endPara();
				if (!over && (top().tag === 'ul' || top().tag === 'ol')) frames.push({ tag: 'li', blocks: [], items: [] });
			}
		},
		ontext(txt) {
			if (dropping) return;
			add(txt.replace(/\s+/g, ' '));
		},
		onclosetag(name) {
			if (dropping) {
				dropping--;
				return;
			}
			const mark = MARKS.get(name);
			if (mark) marks[mark] = Math.max(0, marks[mark] - 1);
			else if (name === 'a') hrefs.pop();
			else if (HEADINGS.has(name) || BREAKS.has(name)) endPara();
			else if (name === 'ul' || name === 'ol' || name === 'blockquote') {
				if (over) over--;
				else if (top().tag === name) pop();
			} else if (name === 'li' && !over && top().tag === 'li') pop();
		}
	});
	parser.write(bodyMarkup(html));
	parser.end();
	while (frames.length > 1) pop();
	endPara();
	return { blocks: root.blocks, images };
}

const LABEL = /^(from|to|cc)\s*:\s*/i;
const unlabel = (s: string): string => s.replace(/\s+/g, ' ').trim().replace(LABEL, '');

function parseHeaderDate(s: string): string | null {
	const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*([AP])M/i.exec(s.trim());
	if (!m) return null;
	const h = (Number(m[4]) % 12) + (m[6]!.toUpperCase() === 'P' ? 12 : 0);
	const pad = (v: string | number): string => String(v).padStart(2, '0');
	return `${m[3]}-${pad(m[1]!)}-${pad(m[2]!)}T${pad(h)}:${m[5]}:00`;
}

function parseAttachment(name: string, onclick: string): MessageAttachment | null {
	const id = /AttachmentDownloadMediaMyMessages'\s*,\s*(\d+)/.exec(onclick)?.[1];
	if (!id) return null;
	const m = /^(.*?)\s*\(([^()]*)\)$/.exec(name);
	return { id, name: m?.[1] || name, size: m?.[2] ?? null };
}

// reaches the log, so only sizes and skyward's own template names, never message text
function detailShape(html: string, fields: ReadonlyMap<string, string>): string {
	const ids = [...fields.keys()].filter((k) => /^\w{1,48}$/.test(k)).slice(0, 12).join(',');
	return `parse:message len=${html.length} iframes=${html.match(/<iframe\b/gi)?.length ?? 0} ids=${ids}`;
}

// html bodies sit in an iframe's srcdoc, plain text in a <p>, a thread has one per message
export function parseMessageDetail(id: string, html: string): MessageDetail {
	const fields = new Map<string, string>();
	const docs: string[] = [];
	const attachments: MessageAttachment[] = [];
	let depth = 0;
	let field = null as { id: string; at: number; txt: string } | null;
	let link = null as { at: number; onclick: string; txt: string } | null;
	let inline = null as { at: number; from: number } | null;

	const parser = new Parser({
		onopentag(name, a) {
			depth++;
			const auto = a['data-automation-id'];
			if (name === 'iframe' && auto === 'messageContent') docs.push(a.srcdoc ?? '');
			else if (auto === 'messageContent') inline = { at: depth, from: parser.endIndex + 1 };
			else if (!field && auto && !fields.has(auto)) field = { id: auto, at: depth, txt: '' };
			if (name === 'a' && a.class?.split(/\s+/).includes('AttachmentDownloadButton')) {
				link = { at: depth, onclick: a.onclick ?? '', txt: '' };
			}
		},
		ontext(txt) {
			if (field) field.txt += txt;
			if (link) link.txt += txt;
		},
		onclosetag() {
			if (inline?.at === depth) {
				docs.push(html.slice(inline.from, parser.startIndex));
				inline = null;
			}
			if (field?.at === depth) {
				fields.set(field.id, field.txt);
				field = null;
			}
			if (link?.at === depth) {
				const att = parseAttachment(link.txt.replace(/\s+/g, ' ').trim(), link.onclick);
				if (att) attachments.push(att);
				link = null;
			}
			depth--;
		}
	});
	parser.write(html);
	parser.end();

	if (!docs.length) throw new SkywardError('parse', 'Message details had no content.', { step: detailShape(html, fields) });

	const bodies = docs.map(parseMessageBody);
	const get = (k: string): string => unlabel(fields.get(k) ?? '');
	return {
		id,
		subject: get('messageSubject'),
		from: get('myMessageHeaderFrom'),
		to: get('myMessageHeaderTo'),
		cc: get('myMessageHeaderNamesOfCarbonCopiedUsers'),
		at: parseHeaderDate(fields.get('myMessageHeaderDate') ?? ''),
		blocks: bodies.flatMap((b, i): BodyBlock[] => (i ? [{ t: 'hr' }, ...b.blocks] : b.blocks)),
		images: bodies.reduce((n, b) => n + b.images, 0),
		attachments,
		read: true
	};
}
