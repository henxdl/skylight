// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { hasWhatIfState, readWhatIfState } from '@skylight/core';
import { api, enforce, HttpFail, readJson, requireSession } from '$lib/server/api';

const MAX_BYTES = 128_000;

// off or device-only means nothing is kept server-side
async function allowed(event: Parameters<typeof requireSession>[0]): Promise<boolean> {
	const ctx = requireSession(event);
	const accounts = event.locals.services.accounts;
	if (await accounts.noStore(ctx.user.id)) return false;
	return (await accounts.getSettings(ctx)).whatIfSave !== false;
}

export const GET = api(async (event) => {
	const ctx = requireSession(event);
	if (!(await allowed(event))) return json({ state: null });
	const vault = await event.locals.services.accounts.vault(ctx);
	return json({ state: await vault.loadWhatIf() });
});

// state null (or empty) deletes the stored copy
export const POST = api(async (event) => {
	const ctx = requireSession(event);
	await enforce(event, `whatif:${ctx.user.id}`, 60, 900);
	const b = await readJson<{ state: unknown }>(event, MAX_BYTES * 2);
	if (!(await allowed(event))) return json({ saved: false });
	const vault = await event.locals.services.accounts.vault(ctx);
	if (b.state == null) {
		await vault.dropWhatIf();
		return json({ saved: false });
	}
	const state = readWhatIfState(b.state);
	if (!hasWhatIfState(state)) {
		await vault.dropWhatIf();
		return json({ saved: false });
	}
	if (JSON.stringify(state).length > MAX_BYTES) throw new HttpFail(413, 'That is too much to save.');
	await vault.saveWhatIf(state);
	return json({ saved: true });
});
