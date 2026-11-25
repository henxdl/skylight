// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { AuthError, clockAt, msBucket } from '@skylight/core';
import type { Tier } from '@skylight/ports';
import { api, clientIp, enforce, errName, failCode, guardSignup, noteFailure, readJson, record, str, strikeSignup } from '$lib/server/api';

export const POST = api(async (event) => {
	const b = await readJson<{ username?: string; password: string; tier: number; skyward: { username: string; password: string } }>(event);
	await enforce(event, `signup:ip:${clientIp(event)}`, 200, 3600);

	const tier = b.tier === 2 ? (2 as Tier) : (1 as Tier);
	const sk = (b.skyward ?? {}) as { username?: unknown; password?: unknown };
	const skyward = { username: str(sk.username).trim(), password: str(sk.password) };
	await guardSignup(event, skyward.username);

	const { accounts } = event.locals.services;
	const input = { username: str(b.username).trim() || skyward.username, password: str(b.password), tier, skyward };
	const encoder = new TextEncoder();
	const stream = new ReadableStream<Uint8Array>({
		async start(controller) {
			const send = (o: unknown) => controller.enqueue(encoder.encode(JSON.stringify(o) + '\n'));
			const started = Date.now();
			try {
				const proof = await accounts.proveSkyward(input, (p) => send({ type: 'progress', ...p }));
				send({ type: 'done', proof });
				record(event, (a) => a.count('login-ms', msBucket('login', Date.now() - started)));
			} catch (e) {
				await strikeSignup(event, skyward.username, e);
				record(event, (a) => a.count('login-fail', `${failCode(e)}:${clockAt(Date.now()).hour}`));
				noteFailure(event, e, e instanceof AuthError ? null : 'stream');
				if (e instanceof AuthError) send({ type: 'error', error: e.message, code: e.code });
				else {
					console.error('verify failed', errName(e));
					send({ type: 'error', error: 'Something went wrong. Please try again.' });
				}
			} finally {
				controller.close();
			}
		}
	});

	return new Response(stream, {
		headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' }
	});
});
