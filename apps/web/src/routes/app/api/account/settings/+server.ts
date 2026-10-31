// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { readNotifyPrefs } from '@skylight/core';
import { api, enforce, requireSession, readJson } from '$lib/server/api';
import { isDefaultGpa } from '$lib/defaultGpa';
import { isPhoneGrade } from '$lib/phoneGrade';
import { isTheme } from '$lib/themes';

const PHONE_INSTALL_MS = 30 * 60_000;

// only known fields get merged in, no free-form blob from the client
export const POST = api(async (event) => {
	const ctx = requireSession(event);
	await enforce(event, `settings:${ctx.user.id}`, 30, 900);
	const b = await readJson<{
		whatsNew: unknown;
		tutorialVersion: unknown;
		theme: unknown;
		defaultGpa: unknown;
		phoneGrade: unknown;
		notify: unknown;
		phoneInstall: unknown;
	}>(event);
	const current = await event.locals.services.accounts.getSettings(ctx);
	const next = { ...current };
	if (typeof b.whatsNew === 'boolean') next.whatsNew = b.whatsNew;
	if (typeof b.tutorialVersion === 'number') next.tutorialVersion = b.tutorialVersion;
	if (isTheme(b.theme)) next.theme = b.theme;
	if (isDefaultGpa(b.defaultGpa)) next.defaultGpa = b.defaultGpa;
	if (isPhoneGrade(b.phoneGrade)) next.phoneGrade = b.phoneGrade;
	if (typeof b.notify === 'object' && b.notify !== null) next.notify = readNotifyPrefs(b.notify);
	if (b.phoneInstall === true) next.phoneInstall = Date.now() + PHONE_INSTALL_MS;
	else if (b.phoneInstall === false) delete next.phoneInstall;
	await event.locals.services.accounts.putSettings(ctx, next);
	return json({ settings: next });
});
