// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { MAX_ADDED, MAX_ADDED_LABEL, readAddedCourses } from '@skylight/core';
import { api, enforce, HttpFail, readJson, requireSession, str } from '$lib/server/api';

// device-only accounts keep these in the browser like their grades
async function allowed(event: Parameters<typeof requireSession>[0]): Promise<boolean> {
	const ctx = requireSession(event);
	return !(await event.locals.services.accounts.noStore(ctx.user.id));
}

export const GET = api(async (event) => {
	const ctx = requireSession(event);
	if (!(await allowed(event))) return json({ added: [] });
	const vault = await event.locals.services.accounts.vault(ctx);
	return json({ added: await vault.loadAdded() });
});

export const POST = api(async (event) => {
	const ctx = requireSession(event);
	await enforce(event, `added:${ctx.user.id}`, 60, 900);
	const b = await readJson<{ added: unknown }>(event);
	if (!Array.isArray(b.added) || b.added.length > MAX_ADDED) throw new HttpFail(400, 'That is too many classes.');
	if (!(await allowed(event))) return json({ saved: false });
	const added = readAddedCourses(
		b.added.map((x: unknown) => (x && typeof x === 'object' ? { ...x, label: str((x as { label?: unknown }).label, MAX_ADDED_LABEL).trim() } : x))
	);
	const vault = await event.locals.services.accounts.vault(ctx);
	if (!added.length) await vault.dropAdded();
	else await vault.saveAdded(added);
	return json({ saved: added.length > 0, added });
});
