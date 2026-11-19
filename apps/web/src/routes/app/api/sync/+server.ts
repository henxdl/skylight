// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import {
	AuthError,
	CookieJar,
	DEFAULT_DISTRICT,
	HttpClient,
	SkywardError,
	buildFromCheckpoint,
	requestTap,
	syncIntoVault,
	legendEntries,
	schoolYearOf,
	unknownCodes,
	type Snapshot,
	type SkywardErrorKind
} from '@skylight/core';
import { HttpFail, api, clientIp, enforce, enforceSyncLimits, errName, isMobile, localCreds, noteFailure, readJson, record, requireSession, str } from '$lib/server/api';
import { classifyOutage, noteOutage, outageLine } from '$lib/server/health';
import { guestToken } from '$lib/server/guest';

// guest mode: password only lives for this one request, never stored
const MESSAGES: Record<SkywardErrorKind, string> = {
	credentials: 'Skyward rejected that username or password.',
	expired: 'The Skyward session expired mid-sync. Please try again.',
	transport: "Couldn't reach Skyward. Please try again in a moment.",
	protocol: 'Skyward responded in a way we did not expect. Please try again.',
	parse: 'Skyward returned data we could not read. Please try again.',
	'rate-limited': 'Skyward asked us to slow down. Wait a minute and try again.'
};

function failMessage(e: unknown): string {
	if (e instanceof SkywardError) return MESSAGES[e.kind];
	if (e instanceof AuthError) return e.code === 'skyward-required' ? 'No Skyward credentials are saved. Add them in Settings.' : e.message;
	const o = classifyOutage(e, Date.now());
	if (o.reason !== 'unknown') {
		noteOutage(o, Date.now());
		return outageLine(o);
	}
	return 'Something went wrong on our end. Please try again.';
}

const schoolOf = (s: Snapshot): string | null =>
	s.academicHistory?.terms.find((t) => t.schoolYear === schoolYearOf(new Date().toISOString().slice(0, 10)))?.school ?? null;

function readPrevious(v: unknown): Snapshot | null {
	const prev = v as { version?: unknown; districtId?: unknown } | null | undefined;
	return prev && typeof prev === 'object' && prev.version === 3 && prev.districtId === DEFAULT_DISTRICT.id ? (v as Snapshot) : null;
}

export const POST = api(async (event) => {
	// guest sends back its existing snapshot so unchanged grades don't get re-read
	if (Number(event.request.headers.get('content-length') ?? 0) > 2_000_000) throw new HttpFail(413, 'Request too large.');
	const b = await readJson<{ useStored: boolean; username: string; password: string; previous: unknown; resume: string }>(event);
	const { accounts, subrequestBudget } = event.locals.services;
	const budget = subrequestBudget === undefined ? {} : { budget: subrequestBudget };

	let run: (send: (o: unknown) => void) => Promise<void>;

	if (b.useStored === true) {
		const ctx = requireSession(event);
		await enforce(event, `sync:user:${ctx.user.id}`, 20, 3600);
		const local = await localCreds(event, ctx, b);
		if (local) await enforceSyncLimits(event, local.username);
		const vault = await accounts.vault(ctx);
		// tier 2 shares the stored checkpoint with the cron run; tier 1 gets it back sealed, the browser can't read it
		const owner = { user: ctx.user.id };
		const stored = ctx.user.tier === 2;
		const checkpoint = stored ? 'stored' : await accounts.openCheckpoint(owner, str(b.resume, 16_000));
		const device = !stored && (await accounts.noStore(ctx.user.id)) ? { store: false as const, previous: readPrevious(b.previous) } : {};
		run = async (send) => {
			const r = await syncIntoVault(vault, (p) => send({ type: 'progress', ...p }), DEFAULT_DISTRICT, {
				...budget,
				checkpoint,
				...device,
				...(local ? { credentials: local } : {})
			});
			const resume = !stored && r.checkpoint ? await accounts.sealCheckpoint(owner, r.checkpoint) : null;
			send({ type: 'done', snapshot: r.snapshot, changes: r.changes, resume });
			record(event, async (a) => {
				await a.count('sync', 'account');
				await a.seen('student', ctx.user.skywardHash, schoolOf(r.snapshot));
				for (const c of unknownCodes(r.snapshot.attendance, DEFAULT_DISTRICT)) await a.count('attendance-code', c);
				for (const c of legendEntries(r.snapshot.attendance)) await a.count('attendance-legend', c);
			});
		};
	} else {
		const username = str(b.username).trim();
		const password = str(b.password);
		if (!username || !password) throw new HttpFail(400, 'Username and password are required.');
		// a cold sync re-runs up to 4 times and the open tab checks every 5 minutes, so one guest can
		// need 8 in 10 minutes; a school network shares one ip, hence the wider ip limit
		await enforce(event, `sync:ip:${clientIp(event)}`, 24, 600);
		await enforce(event, `sync:skyward:${username.toLowerCase()}:${clientIp(event)}`, 12, 600);
		await enforce(event, `sync:skyward-all:${username.toLowerCase()}`, 30, 600);
		const previous = readPrevious(b.previous);
		// continuation runs come seconds apart, so they resume the sign-in the browser hands back sealed
		const owner = { guest: { username, password } };
		const checkpoint = await accounts.openCheckpoint(owner, str(b.resume, 16_000));
		run = async (send) => {
			const tap = requestTap();
			const r = await buildFromCheckpoint(
				new HttpClient({ jar: new CookieJar(), onTrace: tap.fire }),
				DEFAULT_DISTRICT,
				{ username, password },
				(p) => send({ type: 'progress', ...p }),
				{ previous, checkpoint, tap, ...budget }
			);
			const resume = r.checkpoint ? await accounts.sealCheckpoint(owner, r.checkpoint) : null;
			send({ type: 'done', snapshot: r.snapshot, changes: null, resume, guestToken: await guestToken(event, username, password).catch(() => null) });
			record(event, async (a) => {
				await a.count('sync', 'guest');
				const key = await accounts.studentKey(username);
				await a.seen('student', key, schoolOf(r.snapshot));
				for (const c of unknownCodes(r.snapshot.attendance, DEFAULT_DISTRICT)) await a.count('attendance-code', c);
				for (const c of legendEntries(r.snapshot.attendance)) await a.count('attendance-legend', c);
				if (isMobile(event)) await a.seen('mobile', key);
				if (!(await accounts.hasStudent(username))) await a.seen('guest', key);
			});
		};
	}

	const encoder = new TextEncoder();
	const stream = new ReadableStream<Uint8Array>({
		async start(controller) {
			const send = (o: unknown) => controller.enqueue(encoder.encode(JSON.stringify(o) + '\n'));
			try {
				await run(send);
			} catch (e) {
				// never log the message, it can carry raw response text
				console.error('sync failed', e instanceof SkywardError ? e.detail : errName(e));
				noteFailure(event, e, e instanceof SkywardError || e instanceof AuthError ? null : 'stream');
				send({ type: 'error', kind: e instanceof SkywardError ? e.kind : 'internal', message: failMessage(e) });
			} finally {
				controller.close();
			}
		}
	});

	return new Response(stream, {
		headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' }
	});
});
