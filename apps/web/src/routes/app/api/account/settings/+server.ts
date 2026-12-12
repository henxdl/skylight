// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import { json } from '@sveltejs/kit';
import { isGpaRules, readNotifyPrefs } from '@skylight/core';
import { api, enforce, requireSession, readJson } from '$lib/server/api';
import { isDefaultGpa } from '$lib/defaultGpa';
import { isHiddenCourses } from '$lib/hiddenCourses';
import { isPhoneGrade } from '$lib/phoneGrade';
import { isTheme } from '$lib/themes';

const PHONE_INSTALL_MS = 30 * 60_000;
const SEEN_SKEW_MS = 5 * 60_000;

// seen only moves forward, so a device with a stale copy can't bring old changes back as new
function newerSeen(v: unknown, prev: unknown): v is string {
	if (typeof v !== 'string' || v.length > 40) return false;
	const t = Date.parse(v);
	if (!Number.isFinite(t) || t > Date.now() + SEEN_SKEW_MS) return false;
	const was = typeof prev === 'string' ? Date.parse(prev) : NaN;
	return !Number.isFinite(was) || t > was;
}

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
		hiddenCourses: unknown;
		notify: unknown;
		phoneInstall: unknown;
		phoneUsed: unknown;
		securitySeen: unknown;
		whatIfSave: unknown;
		hideGpa: unknown;
		activitySeen: unknown;
		gpaRules: unknown;
	}>(event);
	const current = await event.locals.services.accounts.getSettings(ctx);
	const next = { ...current };
	if (typeof b.whatsNew === 'boolean') next.whatsNew = b.whatsNew;
	if (typeof b.tutorialVersion === 'number') next.tutorialVersion = b.tutorialVersion;
	if (isTheme(b.theme)) next.theme = b.theme;
	if (isDefaultGpa(b.defaultGpa)) next.defaultGpa = b.defaultGpa;
	if (isPhoneGrade(b.phoneGrade)) next.phoneGrade = b.phoneGrade;
	if (isHiddenCourses(b.hiddenCourses)) next.hiddenCourses = b.hiddenCourses;
	if (typeof b.notify === 'object' && b.notify !== null) next.notify = readNotifyPrefs(b.notify);
	if (typeof b.whatIfSave === 'boolean') next.whatIfSave = b.whatIfSave;
	if (typeof b.hideGpa === 'boolean') next.hideGpa = b.hideGpa;
	if (isGpaRules(b.gpaRules)) next.gpaRules = b.gpaRules;
	if (newerSeen(b.activitySeen, current.activitySeen)) next.activitySeen = b.activitySeen;
	if (b.phoneUsed === true) next.phoneUsed = true;
	if (b.securitySeen === true) next.securitySeen = true;
	if (b.phoneInstall === true) next.phoneInstall = Date.now() + PHONE_INSTALL_MS;
	else if (b.phoneInstall === false) delete next.phoneInstall;
	await event.locals.services.accounts.putSettings(ctx, next);
	if (b.whatIfSave === false) await (await event.locals.services.accounts.vault(ctx)).dropWhatIf();
	return json({ settings: next });
});
