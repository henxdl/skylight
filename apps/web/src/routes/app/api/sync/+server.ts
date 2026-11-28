// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import {
	AuthError,
	DEFAULT_DISTRICT,
	SkywardError,
	syncIntoVault,
	legendEntries,
	currentSchool,
	schoolYearOf,
	unknownCodes,
	clockAt,
	msBucket,
	newGradeCount,
	type Snapshot,
	type SkywardErrorKind
} from '@skylight/core';
import { HttpFail, api, enforce, enforceSyncLimits, errName, failCode, localCreds, noteFailure, readJson, record, requireSession, str } from '$lib/server/api';
import { classifyOutage, noteOutage, outageLine } from '$lib/server/health';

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

const schoolOf = (s: Snapshot): string | null => currentSchool(s.academicHistory, schoolYearOf(new Date().toISOString().slice(0, 10)), s.gradeLevel);

function readPrevious(v: unknown): Snapshot | null {
	const prev = v as { version?: unknown; districtId?: unknown } | null | undefined;
	return prev && typeof prev === 'object' && prev.version === 3 && prev.districtId === DEFAULT_DISTRICT.id ? (v as Snapshot) : null;
}

export const POST = api(async (event) => {
	const ctx = requireSession(event);
	if (Number(event.request.headers.get('content-length') ?? 0) > 2_000_000) throw new HttpFail(413, 'Request too large.');
	const b = await readJson<{ username: string; password: string; previous: unknown; resume: string }>(event);
	const { accounts, subrequestBudget } = event.locals.services;
	const budget = subrequestBudget === undefined ? {} : { budget: subrequestBudget };

	await enforce(event, `sync:user:${ctx.user.id}`, 20, 3600);
	const local = await localCreds(event, ctx, b);
	if (local) await enforceSyncLimits(event, local.username);
	const vault = await accounts.vault(ctx);
	// tier 2 shares the stored checkpoint with cron; tier 1 gets it back sealed
	const owner = { user: ctx.user.id };
	const stored = ctx.user.tier === 2;
	const checkpoint = stored ? 'stored' : await accounts.openCheckpoint(owner, str(b.resume, 16_000));
	const device = !stored && (await accounts.noStore(ctx.user.id)) ? { store: false as const, previous: readPrevious(b.previous) } : {};
	const started = Date.now();
	const run = async (send: (o: unknown) => void) => {
		const r = await syncIntoVault(vault, (p) => send({ type: 'progress', ...p }), DEFAULT_DISTRICT, {
			...budget,
			checkpoint,
			...device,
			...(local ? { credentials: local } : {})
		});
		const resume = !stored && r.checkpoint ? await accounts.sealCheckpoint(owner, r.checkpoint) : null;
		send({ type: 'done', snapshot: r.snapshot, changes: r.changes, resume });
		const took = Date.now() - started;
		record(event, async (a) => {
			await a.count('sync', 'account');
			await a.count('sync-ms', `account:${msBucket('sync', took)}`);
			const graded = newGradeCount(r.changes);
			if (graded) {
				const c = clockAt(Date.now());
				await a.count('grades-at', `${c.dow}:${c.hour}`, graded);
			}
			if (r.snapshot.gradeLevel != null) await a.seenIn('week', `g${r.snapshot.gradeLevel}`, ctx.user.skywardHash);
			const school = schoolOf(r.snapshot);
			await a.seen('student', ctx.user.skywardHash, school);
			const h = r.snapshot.academicHistory;
			// only year strings, to see why a school came back empty
			await a.count('school-lookup', school ? 'found' : h ? `none:${h.terms.length}:${h.terms.map((t) => t.schoolYear).sort().at(-1) ?? ''}` : 'no-history');
			for (const c of unknownCodes(r.snapshot.attendance, DEFAULT_DISTRICT)) await a.count('attendance-code', c);
			for (const c of legendEntries(r.snapshot.attendance)) await a.count('attendance-legend', c);
		});
	};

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
				record(event, (a) => a.count('sync-fail', `account:${failCode(e)}:${clockAt(Date.now()).hour}`));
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
