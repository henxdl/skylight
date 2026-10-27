// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { describe, expect, it } from 'vitest';
import { PLANO_ISD } from './districts/plano.js';
import { HttpClient } from './http/client.js';
import { CookieJar } from './http/cookie-jar.js';
import { MESSAGES_COST, buildVueDataForm, fetchAttachment, fetchMessage, fetchMessageList, fetchMessages, readVueBrowse, safeFilename, withSession } from './messages.js';
import { expandVueData, parseMessageBody, parseMessageDetail, parseMessagePage, parseMessages, parseUnreadBadge, safeHref } from './parse/messages.js';

const SCREEN = '/MessageCenter/Message/MyMessages';

// synthetic, shaped like the real reply (oct 2026)
const REPLY = {
	values: {
		MessageID: [9003, 9002, 9001],
		RepliedToName: ['Sam Student', 'Sam Student', 'Sam Student'],
		From: ['Ms. Example', 'Front Office', 'Mr. Sample '],
		Subject: ['Field trip form', 'Picture day', 'Quiz <moved>'],
		TruncatedContent: ['Please return the form\nby Friday...', 'Picture day is next week.', '<b>Bold</b> &amp; plain'],
		MessageTypeID: [73, 73, 73],
		CreatedTime: ['2026-10-26T07:30:12.1234567', '2026-10-20T15:02:00.123456', 'not a date'],
		IsRead: [false, true, true],
		IsHidden: [false, false, false],
		IsHighPriority: [true, false, false],
		HasReplies: [false, false, false],
		HasAttachments: [true, false, false],
		$repeat: [3]
	},
	nonPageableValues: { RecordCount: [] }
};

const CONFIG = {
	key: 'vuebrowse',
	id: 'MyMessagesInboxList',
	hashes: { dataSource: 'H-DS', filterType: 'H-FT', fields: 'H-F' },
	features: {
		dataSource: { identifierField: 'MessageID', searchValue: null, tab: 'Inbox', typeIdentifier: 'mymessages' },
		pagingType: { typeIdentifier: 'InfiniteScroll', pageSize: 20 },
		filterType: { typeIdentifier: 'SearchConditionFilter', filter: { Filter: {} } },
		fields: []
	}
};

const attrJson = (v: unknown): string =>
	JSON.stringify(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;');

const screen = (cfg: unknown = CONFIG): string =>
	`<script>skyward.global.sessionGuidHash = "guid-hash";</script>
	<div id="MessageNotificationContainer" class="notificationContainer" data-aria-label-suffix="unread message" aria-hidden="true"><div class="notificationBubble" data-count="2" style="display:none;"></div></div>
	<div id="MyMessagesInboxList" class="skyVue js-load-action" data-load-action="skyVue.init" data-skyvue="${attrJson(cfg)}"></div>`;

function fakeSkyward(seen: string[], reply: () => Response, html = screen()): typeof fetch {
	return (async (input: string | URL, init: RequestInit = {}) => {
		const url = new URL(String(input));
		seen.push(`${init.method ?? 'GET'} ${url.pathname.replace(/^\/[^/]+/, '')}`);
		if (url.pathname.endsWith(SCREEN) && init.method === 'POST') {
			return new Response(null, {
				status: 302,
				headers: { location: `${url.origin}${url.pathname}?p=PP&w=WW` }
			});
		}
		if (url.pathname.endsWith(SCREEN)) return new Response(html);
		if (url.pathname.endsWith('/SkySys/VueData/GetData/')) {
			const h = new Headers(init.headers);
			const form = new URLSearchParams(String(init.body ?? ''));
			if (h.get('x-csrf-token') !== 'guid-hash' || url.searchParams.get('p') !== 'PP') {
				return new Response('Your current session has changed', { status: 403 });
			}
			if (form.get('dataSourceParametersHash') !== 'H-DS') return new Response('', { status: 400 });
			return reply();
		}
		return new Response('nope', { status: 404 });
	}) as typeof fetch;
}

const client = (f: typeof fetch): HttpClient => new HttpClient({ fetch: f, jar: new CookieJar() });

describe('expandVueData', () => {
	it('reads a null mask as alternating runs, nulls first, and a null takes no column slot', () => {
		const spec = { values: { $repeat: [3], $nullable: [0, 1, 1, 6, 1], a: ['x', 'y'], b: [1, 2] } };
		expect(expandVueData(spec)).toEqual({
			values: [
				{ a: null, b: 1 },
				{ a: 'x', b: 2 },
				{ a: 'y', b: null }
			]
		});
	});

	it('reads plain columns with no mask, the shape the inbox really gets', () => {
		expect(expandVueData({ values: { $repeat: [2], a: ['x', 'y'] } })).toEqual({
			values: [{ a: 'x' }, { a: 'y' }]
		});
	});

	it('gives no rows for a repeat of zero', () => {
		expect(expandVueData({ values: { $repeat: [0], a: [] } })).toEqual({ values: [] });
	});
});

describe('parseMessages', () => {
	const rows = parseMessages(JSON.stringify(REPLY));

	it('maps the columns into messages, newest first as sent', () => {
		expect(rows.map((m) => m.id)).toEqual(['9003', '9002', '9001']);
		expect(rows[0]).toEqual({
			id: '9003',
			from: 'Ms. Example',
			subject: 'Field trip form',
			preview: 'Please return the form\nby Friday...',
			at: '2026-10-26T07:30:12',
			read: false,
			highPriority: true,
			hasAttachments: true
		});
	});

	it('cuts both fraction lengths skyward sends and keeps a bad date as null', () => {
		expect(rows[1]!.at).toBe('2026-10-20T15:02:00');
		expect(rows[2]!.at).toBeNull();
	});

	it('leaves html in the text alone, the page renders it as text', () => {
		expect(rows[2]!.subject).toBe('Quiz <moved>');
		expect(rows[2]!.preview).toBe('<b>Bold</b> &amp; plain');
	});

	it('skips a hidden row and shows no dot when the read flag is missing', () => {
		const out = parseMessages(
			JSON.stringify({ values: { $repeat: [2], MessageID: [1, 2], IsHidden: [true, false] } })
		);
		expect(out.map((m) => m.id)).toEqual(['2']);
		expect(out[0]!.read).toBe(true);
	});

	it('takes an empty inbox as no rows', () => {
		expect(parseMessages(JSON.stringify({ values: { $repeat: [0], MessageID: [] } }))).toEqual([]);
		expect(parseMessages('{"nonPageableValues":{}}')).toEqual([]);
	});

	it('fails as a parse error on anything else, so a bad read keeps the stored inbox', () => {
		for (const bad of ['<html>', 'null', '[]']) {
			expect(() => parseMessages(bad)).toThrow(expect.objectContaining({ kind: 'parse' }) as Error);
		}
	});
});

describe('parseUnreadBadge', () => {
	it('reads the count from the page header', () => {
		expect(parseUnreadBadge(screen())).toBe(2);
	});

	it('is null when the header has no badge', () => {
		expect(parseUnreadBadge('<div id="master"></div>')).toBeNull();
	});
});

describe('buildVueDataForm', () => {
	it('sends the config back with the first-page paging fields the screen uses', () => {
		const form = buildVueDataForm(readVueBrowse(screen(), 'MyMessagesInboxList'));
		expect(form).toMatchObject({
			dataSourceType: 'mymessages',
			identifierField: 'MessageID',
			dataSourceFields: '[]',
			dataSourceFieldsHash: 'H-F',
			filterTypeIdentifier: 'SearchConditionFilter',
			filterTypeHash: 'H-FT',
			pagingTypeIdentifier: 'InfiniteScroll',
			pagingPage: 'first',
			pagingIdentifierValue: ''
		});
		expect(JSON.parse(form.dataSourceParameters!)).toEqual({
			...CONFIG.features.dataSource,
			searchValue: ''
		});
	});
});

describe('fetchMessages', () => {
	it('costs the screen, its redirect and one list post, and never opens a message', async () => {
		const seen: string[] = [];
		const http = client(fakeSkyward(seen, () => new Response(JSON.stringify(REPLY))));
		const out = await fetchMessages(http, PLANO_ISD);
		expect(out).toHaveLength(3);
		expect(seen).toEqual([`POST ${SCREEN}`, `GET ${SCREEN}`, 'POST /SkySys/VueData/GetData/']);
		expect(http.totalRequests).toBe(MESSAGES_COST);
	});

	it('fails as a parse error when the tab has no list config', async () => {
		const http = client(fakeSkyward([], () => new Response('{}'), screen().replace('MyMessagesInboxList', 'Other')));
		await expect(fetchMessages(http, PLANO_ISD)).rejects.toMatchObject({ kind: 'parse' });
	});

	it('reports a 403 as an expired session', async () => {
		const http = client(fakeSkyward([], () => new Response('no', { status: 403 })));
		await expect(fetchMessages(http, PLANO_ISD)).rejects.toMatchObject({ kind: 'expired' });
	});

	it('keeps upstream text out of its errors', async () => {
		const http = client(fakeSkyward([], () => new Response('secret message text')));
		const e = (await fetchMessages(http, PLANO_ISD).catch((x: unknown) => x)) as Error;
		expect(e.message).not.toContain('secret');
	});
});

const page = (ids: number[]): string =>
	JSON.stringify({
		values: {
			MessageID: ids,
			From: ids.map(() => 'Ms. Example'),
			Subject: ids.map((i) => `Subject ${i}`),
			TruncatedContent: ids.map(() => 'Preview'),
			CreatedTime: ids.map(() => '2026-10-26T07:30:12.1234567'),
			IsRead: ids.map(() => true),
			IsHidden: ids.map(() => false),
			IsHighPriority: ids.map(() => false),
			HasAttachments: ids.map(() => false),
			$repeat: [ids.length]
		},
		nonPageableValues: { RecordCount: [] }
	});
const span = (from: number, n: number): number[] => Array.from({ length: n }, (_, i) => from - i);

describe('fetchMessageList', () => {
	function paged(replies: string[], asked: string[]): typeof fetch {
		const base = fakeSkyward([], () => new Response(replies.shift() ?? page([])));
		return (async (input: string | URL, init: RequestInit = {}) => {
			const form = new URLSearchParams(String(init.body ?? ''));
			if (form.has('pagingPage')) asked.push(`${form.get('pagingPage')}:${form.get('pagingIdentifierValue')}`);
			return base(input, init);
		}) as typeof fetch;
	}

	it('stops at a short page and says the inbox ended', async () => {
		const asked: string[] = [];
		const r = await fetchMessageList(client(paged([page(span(100, 17))], asked)), PLANO_ISD);
		expect(r.messages).toHaveLength(17);
		expect(r.next).toBeNull();
		expect(asked).toEqual(['first:']);
	});

	it('walks full pages by last row id, like the client, then hands back a cursor', async () => {
		const asked: string[] = [];
		const replies = [page(span(100, 20)), page(span(80, 20)), page(span(60, 20)), page(span(40, 5))];
		const r = await fetchMessageList(client(paged(replies, asked)), PLANO_ISD);
		expect(asked).toEqual(['first:', 'next:81', 'next:61']);
		expect(r.messages).toHaveLength(60);
		expect(r.next).toBe('41');
	});

	it('resumes from a cursor', async () => {
		const asked: string[] = [];
		const r = await fetchMessageList(client(paged([page(span(40, 5))], asked)), PLANO_ISD, '41');
		expect(asked).toEqual(['next:41']);
		expect(r.next).toBeNull();
	});

	it('pages past a hidden last row', () => {
		const reply = JSON.parse(page([2, 1])) as { values: { IsHidden: boolean[] } };
		reply.values.IsHidden = [false, true];
		const r = parseMessagePage(JSON.stringify(reply));
		expect(r.messages.map((m) => m.id)).toEqual(['2']);
		expect(r).toMatchObject({ lastId: '1', rows: 2 });
	});
});

describe('parseMessageBody', () => {
	it('keeps paragraphs, marks and lists as data', () => {
		const { blocks } = parseMessageBody('<html><head><title>x</title></head><body><p>One <strong>two</strong></p><ul><li>a</li><li><em>b</em></li></ul></body></html>');
		expect(blocks).toEqual([
			{ t: 'p', runs: [{ text: 'One ' }, { text: 'two', b: true }] },
			{ t: 'ul', items: [[{ t: 'p', runs: [{ text: 'a' }] }], [{ t: 'p', runs: [{ text: 'b', i: true }] }]] }
		]);
	});

	it('drops scripts, styles, handlers and frames with their contents', () => {
		const out = JSON.stringify(
			parseMessageBody(`<body><script>alert(1)</script><style>p{}</style><iframe src="https://x.test">in</iframe>
				<p onclick="alert(2)" style="color:red">safe<svg onload="alert(3)"><text>svgtext</text></svg></p></body>`).blocks
		);
		expect(out).toContain('safe');
		expect(out).not.toMatch(/alert|color|svgtext|onclick|in"/);
	});

	it('keeps text from tags it does not know, as text', () => {
		expect(parseMessageBody('<body><p><font color="red">hello</font> <b>&lt;script&gt;</b></p></body>').blocks).toEqual([
			{ t: 'p', runs: [{ text: 'hello ' }, { text: '<script>', b: true }] }
		]);
	});

	it('allows only http, https and mailto links', () => {
		expect(safeHref('https://example.test/a b')).toBe('https://example.test/a%20b');
		expect(safeHref('mailto:a@example.test')).toBe('mailto:a@example.test');
		for (const bad of ['javascript:alert(1)', ' JaVaScRiPt:alert(1)', 'data:text/html,x', 'vbscript:x', '/relative', '//host/x', '']) expect(safeHref(bad)).toBeNull();
		expect(parseMessageBody('<body><p><a href="javascript:alert(1)">x</a><a href="https://a.test/">y</a></p></body>').blocks).toEqual([
			{ t: 'p', runs: [{ text: 'x' }, { text: 'y', href: 'https://a.test/' }] }
		]);
	});

	it('counts remote images instead of showing them', () => {
		const r = parseMessageBody('<body><p>a<img src="https://t.test/pixel.gif" alt="x"></p></body>');
		expect(r.images).toBe(1);
		expect(JSON.stringify(r.blocks)).not.toContain('pixel');
	});

	it('collapses spacer paragraphs and turns br into a line break', () => {
		expect(parseMessageBody('<body><p>&nbsp;</p><p>a<br>b</p><p> &nbsp; </p></body>').blocks).toEqual([{ t: 'p', runs: [{ text: 'a\nb' }] }]);
	});

	it('flattens block tags nested inside each other', () => {
		expect(parseMessageBody('<body><div><div><p>a</p>b</div></div></body>').blocks).toEqual([
			{ t: 'p', runs: [{ text: 'a' }] },
			{ t: 'p', runs: [{ text: 'b' }] }
		]);
	});

	it('keeps the line breaks of a plain text body', () => {
		expect(parseMessageBody('<html><body>one\ntwo</body></html>').blocks).toEqual([{ t: 'p', runs: [{ text: 'one\ntwo' }] }]);
	});

	it('caps absurd nesting so the reader cannot recurse forever', () => {
		const deep = `<body>${'<ul><li>'.repeat(500)}x${'</li></ul>'.repeat(500)}</body>`;
		const depth = (b: unknown): number => (Array.isArray(b) ? Math.max(0, ...b.map(depth)) : b && typeof b === 'object' ? 1 + Math.max(0, ...Object.values(b).map(depth)) : 0);
		expect(depth(parseMessageBody(deep).blocks)).toBeLessThan(20);
	});
});

// synthetic, shaped like a real details screen (oct 2026)
const attr = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const details = (body: string, extra = ''): string => `<div class="messagesDisplay"><div class="myMessageItem">
	<div class="sectionHeader" data-automation-id="messageSubject"><h2 class="sectionHeader__text">Field trip &amp; form</h2></div>
	<div class="myMessageItemWrapper"><div>
	<div class="myMessageHeader" data-automation-id="myMessageHeaderDate"><div>10/5/2026 3:15 PM</div></div>
	<div class="myMessageHeader" data-automation-id="myMessageHeaderFrom"><div>From: Ms. Example</div></div>
	<div class="myMessageHeader messageTextHeader" data-automation-id="myMessageHeaderTo"><div class="messageText">To: Sam Student, Kim Student</div><a class="button"><svg></svg></a></div>
	<div class="myMessageHeader messageTextHeader" data-automation-id="myMessageHeaderNamesOfCarbonCopiedUsers"><div class="messageText">Cc: Mr. Sample</div></div>
	</div>${extra}
	<iframe class="framedHTMLViewer" data-automation-id="messageContent" sandbox="allow-popups" srcdoc="${attr(body)}"></iframe>
	</div></div></div><a id="MarkAsUnread" data-message-id="9003"></a>`;
const BUTTON = `<div><a class="button AttachmentDownloadButton" href="javascript:void(0)" onclick="if ($(this).hasClass('ui-disabled')) return false; skyward.window.loadContent('full','MessageCenter','MessageMaster','AttachmentDownloadMediaMyMessages',612345,undefined,null,this); return false;"><span class="anchorText">Permission slip.pdf (1 MB)</span></a></div>`;

describe('parseMessageDetail', () => {
	it('reads a plain text body from the inline paragraph (real case: most of a real inbox)', () => {
		const html = details('x').replace(/<iframe[^>]*><\/iframe>/, '<p data-automation-id="messageContent">Hi all &amp; parents,<br/><br/>Bring a <b>form</b><br/>Thanks</p></div>');
		const m = parseMessageDetail('9004', html);
		expect(m.subject).toBe('Field trip & form');
		expect(m.blocks).toEqual([{ t: 'p', runs: [{ text: 'Hi all & parents,\nBring a ' }, { text: 'form', b: true }, { text: '\nThanks' }] }]);
	});

	it('names the page shape but no message text when there is no body frame', () => {
		const html = '<div data-automation-id="messageSubject">Secret subject</div><div data-automation-id="a b">x</div>';
		expect(() => parseMessageDetail('1', html)).toThrowError(expect.objectContaining({ step: `parse:message len=${html.length} iframes=0 ids=messageSubject` }) as Error);
	});

	it('reads every header, the attachment and the srcdoc body', () => {
		const m = parseMessageDetail('9003', details('<html><head><meta content="x"></head><body><p>Hello &amp; welcome</p></body></html>', BUTTON));
		expect(m).toEqual({
			id: '9003',
			subject: 'Field trip & form',
			from: 'Ms. Example',
			to: 'Sam Student, Kim Student',
			cc: 'Mr. Sample',
			at: '2026-10-05T15:15:00',
			blocks: [{ t: 'p', runs: [{ text: 'Hello & welcome' }] }],
			images: 0,
			attachments: [{ id: '612345', name: 'Permission slip.pdf', size: '1 MB' }],
			read: true
		});
	});

	it('fails as a parse error on a page with no message', () => {
		expect(() => parseMessageDetail('1', '<html>sign in</html>')).toThrowError(expect.objectContaining({ kind: 'parse' }) as Error);
	});
});

const SID = PLANO_ISD.skyward.sessionCookieName;
const CP = { skyward: { districtId: PLANO_ISD.id, cookies: [], establishedAt: 0 }, usedAt: 1000, classlink: null };
const CREDS = { username: 'u', password: 'p' };

const live = (next: (url: URL, init: RequestInit) => Response, seen: string[] = []) =>
	(async (input: string | URL, init: RequestInit = {}) => {
		const url = new URL(String(input));
		seen.push(url.pathname.replace(/^\/[^/]+/, ''));
		if (url.pathname.endsWith('/Home/StudentAccess/Home')) {
			return new Response(null, { status: 302, headers: { location: `${url.origin}${url.pathname}?p=1&w=2`, 'set-cookie': `${SID}=x; Path=/` } });
		}
		return next(url, init);
	}) as typeof fetch;

describe('fetchMessage', () => {
	it('costs the redirect plus the screen, and needs no list screen first', async () => {
		const seen: string[] = [];
		const http = client(
			live((url) => (url.search.includes('p=') && url.search.includes('w=') ? new Response(details('<body><p>x</p></body>')) : new Response(null, { status: 302, headers: { location: `${url.href}&p=1&w=2` } })), seen)
		);
		const m = await fetchMessage(http, PLANO_ISD, '9003');
		expect(m.subject).toBe('Field trip & form');
		expect(seen).toEqual(['/MessageCenter/Message/Details/9003', '/MessageCenter/Message/Details/9003']);
	});

	it('reports a bounce to sign-in as an expired session', async () => {
		const http = client(live((url) => (url.pathname.includes('SignIn') ? new Response('sign in') : new Response(null, { status: 302, headers: { location: `${url.origin}/PlanoISDTXSky/Security/SignIn` } }))));
		await expect(fetchMessage(http, PLANO_ISD, '9003')).rejects.toMatchObject({ kind: 'expired' });
	});
});

describe('withSession', () => {
	it('says nothing new was minted when the given session carried on', async () => {
		const http = client(live(() => new Response('')));
		const r = await withSession(http, PLANO_ISD, CREDS, CP, async () => 7, () => 2000);
		expect(r).toMatchObject({ value: 7, minted: false });
		expect(r.checkpoint?.usedAt).toBe(2000);
	});
});

describe('fetchAttachment', () => {
	const file = (url: URL): Response =>
		url.searchParams.has('mediaVerificationToken')
			? new Response('%PDF', { headers: { 'content-disposition': `attachment; filename="slip.pdf"; filename*=UTF-8''Permission%20slip.pdf` } })
			: new Response(null, { status: 302, headers: { location: `${url.href}?mediaVerificationToken=T&p=1&w=2` } });

	it('pipes the file through unread and takes the name from upstream', async () => {
		const r = await fetchAttachment(PLANO_ISD, CREDS, CP, '612345', { fetch: live(file), now: () => 2000 });
		expect(r.value.name).toBe('Permission slip.pdf');
		expect(await new Response(r.value.body).text()).toBe('%PDF');
	});

	it('never follows a redirect off skyward with the session cookies', async () => {
		const seen: string[] = [];
		const off = live(() => new Response(null, { status: 302, headers: { location: 'https://evil.test/x?mediaVerificationToken=T' } }), seen);
		await expect(fetchAttachment(PLANO_ISD, CREDS, CP, '1', { fetch: off, now: () => 2000 })).rejects.toBeInstanceOf(Error);
		expect(seen.some((s) => s === '/x')).toBe(false);
	});
});

describe('safeFilename', () => {
	it('strips paths, quotes and control characters', () => {
		expect(safeFilename('..\\..\\etc/pass"wd\r\n.pdf')).toBe('passwd.pdf');
		expect(safeFilename('..')).toBe('attachment');
		expect(safeFilename(null)).toBe('attachment');
	});
});
