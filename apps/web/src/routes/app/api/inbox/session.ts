// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import type { RequestEvent } from '@sveltejs/kit';
import { AuthError, SkywardError, type Checkpoint, type SessionRun, type SkywardCredentials, type SkywardErrorKind } from '@skylight/core';
import { HttpFail, clientIp, enforce, enforceSyncLimits, localCreds, requireSession, str } from '$lib/server/api';

export interface InboxAuthBody extends Record<string, unknown> {
	useStored: boolean;
	username: string;
	password: string;
	resume: string;
}

const MESSAGES: Record<SkywardErrorKind, string> = {
	credentials: 'Skyward rejected your saved login. Update it in Settings.',
	expired: 'The Skyward session ended. Please try again.',
	transport: "Couldn't reach Skyward. Please try again in a moment.",
	protocol: 'Skyward responded in a way we did not expect. Please try again.',
	parse: 'Skyward returned data we could not read. Please try again.',
	'rate-limited': 'Skyward asked us to slow down. Wait a minute and try again.'
};

export const validId = (v: unknown): string => {
	const id = str(v, 16);
	if (!/^\d+$/.test(id)) throw new HttpFail(400, 'Unknown message.');
	return id;
};

export function inboxFail(e: unknown): unknown {
	if (e instanceof AuthError || e instanceof HttpFail) return e;
	const kind: SkywardErrorKind = e instanceof SkywardError ? e.kind : 'protocol';
	// never the message, it can carry response text
	console.error('inbox failed', kind, e instanceof SkywardError ? e.step : e instanceof Error ? e.name : '');
	return new HttpFail(kind === 'credentials' ? 400 : 502, MESSAGES[kind]);
}

export async function inboxRun<T>(
	event: RequestEvent,
	b: Partial<InboxAuthBody>,
	run: (creds: SkywardCredentials, cp: Checkpoint | null) => Promise<SessionRun<T>>
): Promise<{ value: T; resume: string | null }> {
	const { accounts } = event.locals.services;

	if (b.useStored === true) {
		const ctx = requireSession(event);
		await enforce(event, `inbox:user:${ctx.user.id}`, 60, 600);
		const local = await localCreds(event, ctx, b);
		const vault = await accounts.vault(ctx);
		const creds = local ?? (await vault.loadCredentials());
		if (!creds) throw new AuthError('skyward-required');
		const owner = { user: ctx.user.id };
		const stored = ctx.user.tier === 2;
		const cp = stored ? await vault.loadCheckpoint().catch(() => null) : await accounts.openCheckpoint(owner, str(b.resume, 16_000));
		if (local && !cp) await enforceSyncLimits(event, local.username);
		const r = await run(creds, cp).catch((e: unknown) => {
			throw inboxFail(e);
		});
		// shared with cron, a reused session can't put back a stale copy
		if (stored && r.minted && r.checkpoint) await vault.saveCheckpoint(r.checkpoint).catch(() => {});
		return { value: r.value, resume: !stored && r.checkpoint ? await accounts.sealCheckpoint(owner, r.checkpoint) : null };
	}

	const username = str(b.username).trim();
	const password = str(b.password);
	if (!username || !password) throw new HttpFail(400, 'Username and password are required.');
	const owner = { guest: { username, password } };
	const cp = await accounts.openCheckpoint(owner, str(b.resume, 16_000));
	const ip = clientIp(event);
	await enforce(event, `inbox:ip:${ip}`, 120, 600);
	// same counters as sync, or this is a second password-guessing proxy
	if (!cp) {
		await enforce(event, `sync:ip:${ip}`, 24, 600);
		await enforce(event, `sync:skyward:${username.toLowerCase()}:${ip}`, 12, 600);
		await enforce(event, `sync:skyward-all:${username.toLowerCase()}`, 30, 600);
	}
	const r = await run({ username, password }, cp).catch((e: unknown) => {
		throw inboxFail(e);
	});
	return { value: r.value, resume: r.checkpoint ? await accounts.sealCheckpoint(owner, r.checkpoint) : null };
}
