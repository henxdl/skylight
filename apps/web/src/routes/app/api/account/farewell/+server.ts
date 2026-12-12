// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { api, clientIp, enforce, readJson, record, str } from '$lib/server/api';

const REASONS = new Set(['not-needed', 'graduated', 'privacy', 'broken', 'skyward-fine', 'other']);

export const POST = api(async (event) => {
	await enforce(event, `farewell:ip:${clientIp(event)}`, 30, 900);
	const b = await readJson<{ token: string; reason: string; note: string }>(event);
	const reason = REASONS.has(str(b.reason)) ? str(b.reason) : null;
	const note = str(b.note, 1000).trim();
	const { accounts, feedback } = event.locals.services;
	const userId = await accounts.farewell(str(b.token, 64));
	if (!userId) return json({ ok: true });
	if (reason)
		record(event, async (a) => {
			await a.count('leave', reason);
		});
	// feedback.user_id is set null when the account is purged, so the note outlives it
	if (note) await feedback.submit({ category: 'other', message: `Deleted account (${reason ?? 'no reason'}): ${note}` }, userId);
	return json({ ok: true });
});
