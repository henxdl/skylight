// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
// drives the real sign-in chain and buildSnapshot against a fake skyward that can kill sessions, through the injected fetch
import { describe, expect, it, vi } from 'vitest';
import type { AccountStore, BlobKind } from '@skylight/ports';
import { generateDek } from '../crypto/envelope.js';
import { PLANO_ISD } from '../skyward/districts/plano.js';
import { HttpClient } from '../skyward/http/client.js';
import { CookieJar } from '../skyward/http/cookie-jar.js';
import { CLASSLINK_TTL_MS, SESSION_SOFT_TTL_MS } from '../skyward/session.js';
import {
	buildFromCheckpoint,
	openCheckpoint,
	resumeFrom,
	sealCheckpoint,
	type Checkpoint
} from './checkpoint.js';
import { AccountService } from './service.js';
import { syncIntoVault } from './sync.js';
import { Vault } from './vault.js';

const BASE = 'https://skyward.iscorp.com/PlanoISDTXSky';
const P = 'StudentGrades-1';
const CREDS = { username: 'u', password: 'p' };
const SECRET = 'x'.repeat(32);
const T0 = Date.parse('2026-10-29T15:00:00.000Z');
// sign-in hops in this fake: launchpad, tenant entry, adfs x3, assertion post and its redirect, idp select x3, sts x2, validate
const COLD = 13;
// idp select x3, sts x2, validate
const CLASSLINK = 6;

interface World {
	sky: Set<string>;
	cl: Set<string>;
	n: number;
	// skyward drops the session when the grid is next asked for, like a student signing in themselves
	killOnGrid: boolean;
	log: string[];
}

const html = (body: string, cookies: string[] = []) => {
	const headers = new Headers({ 'content-type': 'text/html' });
	for (const c of cookies) headers.append('set-cookie', c);
	return new Response(body, { headers });
};
const redirect = (location: string, cookies: string[] = []) => {
	const headers = new Headers({ location });
	for (const c of cookies) headers.append('set-cookie', c);
	return new Response(null, { status: 302, headers });
};
const form = (action: string, saml?: string) =>
	html(
		`<form action="${action}" method="post">${saml ? `<input type="hidden" name="SAMLResponse" value="${saml}">` : ''}</form>`
	);
const cookieOf = (cookie: string, name: string) =>
	new RegExp(`(?:^|; )${name}=([^;]*)`).exec(cookie)?.[1] ?? '';

const GRID_PAGE = `<script>var x = { sessionGuidHash: 'guid-hash' };
skyward.browse.browseList['${P}'] = { routeModule:"Grading",routeObject:"StudentGrades" };</script>`;
const GRID =
	`<table><tr>${['Class', 'Missing Assignments', 'NW1'].map((l, i) => `<td><div id="${P}_unlockedHeaderColumnText_${i}"><div>${l}</div></div></td>`).join('')}</tr></table>` +
	`<table><tr id="${P}_unlockedRow0"><td id="${P}_row0_col0"><a data-studentsectionid="A" data-coursedescription="ALGEBRA" data-coursecode="CA"></a></td>` +
	`<td id="${P}_row0_col1">0</td><td id="${P}_row0_col2"><div></div></td></tr></table>`;

function world(): World {
	return { sky: new Set(), cl: new Set(), n: 0, killOnGrid: false, log: [] };
}

function fakeSkyward(w: World): typeof fetch {
	return (async (input: string | URL, init: RequestInit = {}) => {
		const url = new URL(String(input));
		const method = init.method ?? 'GET';
		const cookie = new Headers(init.headers).get('cookie') ?? '';
		const key = `${method} ${url.host}${url.pathname}`;
		w.log.push(key);
		switch (key) {
			case 'GET launchpad.classlink.com/pisd': {
				const id = `cl${++w.n}`;
				w.cl.add(id);
				return html('launchpad', [`clsession=${id}; Domain=classlink.com; path=/`]);
			}
			case 'GET tenant-management-service.classlink.io/login/v3.0/authenticate':
				return redirect('https://dirsync.pisd.edu/adfs/ls/idpinitiatedsignon.aspx?SAMLRequest=r');
			case 'GET dirsync.pisd.edu/adfs/ls/idpinitiatedsignon.aspx':
				return cookie.includes('MSISAuth')
					? form('/x', 'adfs')
					: form('/adfs/ls/idpinitiatedsignon.aspx?SAMLRequest=r');
			case 'POST dirsync.pisd.edu/adfs/ls/idpinitiatedsignon.aspx':
				return new URLSearchParams(String(init.body)).get('Password') === CREDS.password
					? html('ok', ['MSISAuth=1; path=/'])
					: form('/adfs');
			case 'POST tenant-management-service.classlink.io/login/v3.0/authenticate':
				return redirect('https://myapps.classlink.com/home');
			case 'GET myapps.classlink.com/home':
				return html('home');
			case 'GET idp.classlink.com/sso/select/YW9adUh6V2NONEk9':
				// a dead clsession bounces back to classlink's own login page
				return w.cl.has(cookieOf(cookie, 'clsession'))
					? redirect('https://idp.classlink.com/sso/module/xyz')
					: redirect('https://launchpad.classlink.com/pisd');
			case 'GET idp.classlink.com/sso/module/xyz':
				return redirect('https://idp.classlink.com/sso/lpssotoken/xyz');
			case 'GET idp.classlink.com/sso/lpssotoken/xyz':
				return form('/x', 'clsky');
			case 'POST skyward.iscorp.com/PlanoISDTXSkySTS/SSOAuthentication/AuthenticateSAMLResponse':
				return cookieOf(cookie, 'SessionIDPlanoISDTXSky')
					? redirect(`${BASE}/Session/Signin`)
					: form('/PlanoISDTXSkySTS/SSOAuthentication/Finish', 'relay');
			case 'POST skyward.iscorp.com/PlanoISDTXSkySTS/SSOAuthentication/Finish': {
				const id = `sky${++w.n}`;
				w.sky.add(id);
				return redirect(`${BASE}/Home/StudentAccess/Home`, [
					`SessionIDPlanoISDTXSky=${id}; path=/`
				]);
			}
		}
		const live = w.sky.has(cookieOf(cookie, 'SessionIDPlanoISDTXSky'));
		if (key === 'GET skyward.iscorp.com/PlanoISDTXSky/Home/StudentAccess/Home') {
			return redirect(
				live
					? `${BASE}/Grading/StudentSection/StudentAccess`
					: 'https://skyward.iscorp.com/PlanoISDTXSkySTS/Session/Signin?area=Home'
			);
		}
		if (
			key === 'POST skyward.iscorp.com/PlanoISDTXSky/Grading/StudentSection/StudentAccess' &&
			w.killOnGrid
		) {
			w.killOnGrid = false;
			w.sky.clear();
		}
		if (!live || !w.sky.has(cookieOf(cookie, 'SessionIDPlanoISDTXSky')))
			return new Response('', { status: 401 });
		if (key === 'POST skyward.iscorp.com/PlanoISDTXSky/Grading/StudentSection/StudentAccess')
			return redirect(`${BASE}/Grading/StudentSection/StudentAccess?w=WW&p=PP`);
		if (key === 'GET skyward.iscorp.com/PlanoISDTXSky/Grading/StudentSection/StudentAccess')
			return new Response(GRID_PAGE);
		if (key === 'POST skyward.iscorp.com/PlanoISDTXSky/Grading/StudentGrades/GetBrowse')
			return new Response(JSON.stringify({ html: GRID }));
		// list, attendance, history, grade level: not under test, they fail and fall back
		return new Response('nope', { status: 404 });
	}) as typeof fetch;
}

// requests spent before the first grid load, i.e. what sign-in cost
const signInCost = (w: World, from = 0) =>
	w.log.slice(from).findIndex((k) => k.endsWith('/Grading/StudentSection/StudentAccess'));

async function run(w: World, checkpoint: Checkpoint | null, at = T0) {
	const from = w.log.length;
	const http = new HttpClient({ fetch: fakeSkyward(w), jar: new CookieJar() });
	const r = await buildFromCheckpoint(http, PLANO_ISD, CREDS, undefined, {
		checkpoint,
		budget: 46,
		now: () => at
	});
	return { ...r, cost: signInCost(w, from), log: w.log.slice(from) };
}

describe('buildFromCheckpoint', () => {
	it('signs in cold with the full chain and saves both checkpoints', async () => {
		const w = world();
		const r = await run(w, null);
		expect(r.cost).toBe(COLD);
		expect(r.snapshot.courses.map((c) => c.id)).toEqual(['A']);
		expect(r.checkpoint).toMatchObject({ usedAt: T0, classlink: { at: T0 } });
		expect(r.checkpoint!.skyward!.cookies.map((c) => c.name)).toEqual(['SessionIDPlanoISDTXSky']);
		expect(r.checkpoint!.classlink!.cookies.map((c) => c.name)).toEqual(['clsession']);
	});

	it('reuses a live skyward session for one request (cron run 15 minutes later)', async () => {
		const w = world();
		const first = await run(w, null);
		const r = await run(w, first.checkpoint, T0 + 14 * 60_000);
		expect(r.cost).toBe(1);
		// classlink wasn't touched, so its clock keeps the old time
		expect(r.checkpoint).toMatchObject({ usedAt: T0 + 14 * 60_000, classlink: { at: T0 } });
	});

	it('falls back to classlink when skyward killed the session, without touching adfs', async () => {
		const w = world();
		const first = await run(w, null);
		w.sky.clear();
		const r = await run(w, first.checkpoint, T0 + 60_000);
		expect(r.cost).toBe(1 + CLASSLINK);
		expect(r.log.some((k) => k.includes('adfs'))).toBe(false);
		expect(r.checkpoint!.classlink!.at).toBe(T0 + 60_000);
	});

	it('falls back to the password when both sessions are dead, and still finishes the sync', async () => {
		const w = world();
		const first = await run(w, null);
		w.sky.clear();
		w.cl.clear();
		const r = await run(w, first.checkpoint, T0 + 60_000);
		// dead validate, then a dead clsession bounced to classlink's login page, then the full chain
		expect(r.cost).toBe(1 + 2 + COLD);
		expect(r.snapshot.courses).toHaveLength(1);
	});

	it('skips a skyward session past the idle timeout instead of spending a request on it', async () => {
		const w = world();
		const first = await run(w, null);
		const r = await run(w, first.checkpoint, T0 + SESSION_SOFT_TTL_MS + 1);
		expect(r.log[0]).toBe('GET idp.classlink.com/sso/select/YW9adUh6V2NONEk9');
		expect(r.cost).toBe(CLASSLINK);
	});

	it('re-signs in once from classlink when the session is killed mid-sync (seen live as a 401)', async () => {
		const w = world();
		const first = await run(w, null);
		w.killOnGrid = true;
		const r = await run(w, first.checkpoint, T0 + 60_000);
		expect(r.snapshot.courses).toHaveLength(1);
		const grids = r.log.filter(
			(k) => k === 'POST skyward.iscorp.com/PlanoISDTXSky/Grading/StudentSection/StudentAccess'
		);
		expect(grids).toHaveLength(2);
		expect(r.log.some((k) => k.includes('adfs'))).toBe(false);
	});

	it('gives up after one retry when the session keeps dying', async () => {
		const w = world();
		let kills = 0;
		const killing = (async (input: string | URL, init?: RequestInit) => {
			if (
				String(input).endsWith('/Grading/StudentSection/StudentAccess') &&
				init?.method === 'POST'
			) {
				kills++;
				w.sky.clear();
			}
			return fakeSkyward(w)(input, init);
		}) as typeof fetch;
		const attempt = buildFromCheckpoint(
			new HttpClient({ fetch: killing, jar: new CookieJar() }),
			PLANO_ISD,
			CREDS,
			undefined,
			{ now: () => T0 }
		);
		await expect(attempt).rejects.toMatchObject({ name: 'SkywardError', status: 401 });
		expect(kills).toBe(2);
	});

	it('reports a wrong password as a credentials error after a dead resume', async () => {
		const w = world();
		const first = await run(w, null);
		w.sky.clear();
		w.cl.clear();
		const http = new HttpClient({ fetch: fakeSkyward(w), jar: new CookieJar() });
		const attempt = buildFromCheckpoint(
			http,
			PLANO_ISD,
			{ username: 'u', password: 'wrong' },
			undefined,
			{ checkpoint: first.checkpoint, now: () => T0 }
		);
		await expect(attempt).rejects.toMatchObject({ kind: 'credentials' });
	});
});

describe('resumeFrom', () => {
	const sky = { districtId: PLANO_ISD.id, cookies: [], establishedAt: T0 };
	const cl = {
		cookies: [
			{
				name: 'clsession',
				value: 'c',
				domain: 'classlink.com',
				path: '/',
				hostOnly: false,
				secure: true
			}
		],
		at: T0
	};

	it('prefers skyward, carrying classlink as the next fallback', () => {
		expect(
			resumeFrom({ skyward: sky, usedAt: T0, classlink: cl }, CREDS, PLANO_ISD, T0 + 1)
		).toMatchObject({ from: 'skyward', classlink: cl.cookies });
	});

	it('drops classlink once it is past its ttl, and everything for another district', () => {
		expect(
			resumeFrom(
				{ skyward: null, usedAt: T0, classlink: cl },
				CREDS,
				PLANO_ISD,
				T0 + CLASSLINK_TTL_MS + 1
			)
		).toEqual({ from: 'credentials', credentials: CREDS });
		const other = { skyward: { ...sky, districtId: 'elsewhere' }, usedAt: T0, classlink: null };
		expect(resumeFrom(other, CREDS, PLANO_ISD, T0).from).toBe('credentials');
	});
});

describe('sealed checkpoints', () => {
	const cp: Checkpoint = {
		skyward: { districtId: PLANO_ISD.id, cookies: [], establishedAt: T0 },
		usedAt: T0,
		classlink: null
	};

	it('opens for the same owner within its ttl', async () => {
		const sealed = await sealCheckpoint(SECRET, cp, 'user:a', T0);
		expect(sealed).not.toContain('PlanoISD');
		expect(await openCheckpoint(SECRET, sealed, 'user:a', T0 + 1)).toEqual(cp);
	});

	it('refuses another owner, another secret, an expired one and junk', async () => {
		const sealed = await sealCheckpoint(SECRET, cp, 'user:a', T0);
		expect(await openCheckpoint(SECRET, sealed, 'user:b', T0)).toBeNull();
		expect(await openCheckpoint(SECRET, sealed, 'guest:a', T0)).toBeNull();
		expect(await openCheckpoint('y'.repeat(32), sealed, 'user:a', T0)).toBeNull();
		expect(await openCheckpoint(SECRET, sealed, 'user:a', T0 + CLASSLINK_TTL_MS)).toBeNull();
		expect(await openCheckpoint(SECRET, 'v1.junk.junk', 'user:a', T0)).toBeNull();
		expect(await openCheckpoint(SECRET, 42, 'user:a', T0)).toBeNull();
	});
});

describe('AccountService checkpoint sealing', () => {
	const svc = new AccountService({} as AccountStore, { sessionSecret: SECRET, now: () => T0 });
	const cp: Checkpoint = { skyward: null, usedAt: T0, classlink: null };

	it('pins a guest checkpoint to the exact login, password included', async () => {
		const sealed = await svc.sealCheckpoint({ guest: CREDS }, cp);
		expect(await svc.openCheckpoint({ guest: { username: ' U ', password: 'p' } }, sealed)).toEqual(
			cp
		);
		expect(
			await svc.openCheckpoint({ guest: { username: 'u', password: 'wrong' } }, sealed)
		).toBeNull();
		expect(
			await svc.openCheckpoint({ guest: { username: 'v', password: 'p' } }, sealed)
		).toBeNull();
		expect(await svc.openCheckpoint({ user: 'u' }, sealed)).toBeNull();
	});

	it('pins a signed-in checkpoint to the user id', async () => {
		const sealed = await svc.sealCheckpoint({ user: 'a' }, cp);
		expect(await svc.openCheckpoint({ user: 'a' }, sealed)).toEqual(cp);
		expect(await svc.openCheckpoint({ user: 'b' }, sealed)).toBeNull();
	});
});

describe('stored checkpoints', () => {
	function memStore() {
		const rows = new Map<string, { ciphertext: string; updatedAt: number }>();
		return {
			rows,
			store: {
				getBlob: async (u: string, k: BlobKind) => rows.get(`${u}:${k}`) ?? null,
				putBlob: async (u: string, k: BlobKind, ciphertext: string, now: number) =>
					void rows.set(`${u}:${k}`, { ciphertext, updatedAt: now }),
				deleteBlob: async (u: string, k: BlobKind) => void rows.delete(`${u}:${k}`)
			} as unknown as AccountStore
		};
	}
	const cp: Checkpoint = { skyward: null, usedAt: T0, classlink: null };

	it('round-trips under the vault key and is bound to its owner and kind', async () => {
		const { rows, store } = memStore();
		const dek = generateDek();
		await new Vault(store, 'a', dek, () => T0).saveCheckpoint(cp);
		expect(await new Vault(store, 'a', dek, () => T0).loadCheckpoint()).toEqual(cp);

		rows.set('b:checkpoint', rows.get('a:checkpoint')!);
		await expect(new Vault(store, 'b', dek, () => T0).loadCheckpoint()).rejects.toThrow();
		rows.set('a:credential', rows.get('a:checkpoint')!);
		await expect(new Vault(store, 'a', dek, () => T0).loadCredentials()).rejects.toThrow();

		await new Vault(store, 'a', dek, () => T0).dropCheckpoint();
		expect(rows.has('a:checkpoint')).toBe(false);
	});

	it('recovers a stored checkpoint whose skyward session died (real bg-sync-failed:parse case)', async () => {
		const { store } = memStore();
		const v = new Vault(store, 'a', generateDek(), Date.now);
		const w = world();
		const first = await run(w, null, Date.now());
		await v.saveCredentials(CREDS);
		await v.saveCheckpoint(first.checkpoint!);
		w.sky.clear();

		vi.stubGlobal('fetch', fakeSkyward(w));
		const r = await syncIntoVault(v, undefined, PLANO_ISD, { checkpoint: 'stored' }).finally(() => vi.unstubAllGlobals());
		expect(r.snapshot.courses).toHaveLength(1);
		expect(w.sky.size).toBe(1);
		expect((await v.loadCheckpoint())?.skyward?.cookies.map((c) => c.value)).toEqual([...w.sky]);
	});

	it('leaves the vault untouched when the browser keeps the grades', async () => {
		const { rows, store } = memStore();
		const v = new Vault(store, 'a', generateDek(), Date.now);
		const w = world();
		vi.stubGlobal('fetch', fakeSkyward(w));
		try {
			const opts = { store: false as const, credentials: CREDS };
			const first = await syncIntoVault(v, undefined, PLANO_ISD, { ...opts, previous: null });
			expect(first.snapshot.courses).toHaveLength(1);
			expect(first.changes).toBeNull();
			const next = await syncIntoVault(v, undefined, PLANO_ISD, { ...opts, previous: first.snapshot, checkpoint: first.checkpoint ?? null });
			expect(next.snapshot.courses).toHaveLength(1);
		} finally {
			vi.unstubAllGlobals();
		}
		expect([...rows.keys()]).toEqual([]);
	});
});
