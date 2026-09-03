import { json } from '@sveltejs/kit';
import { api, enforce, requireSession, readJson } from '$lib/server/api';
import { isDefaultGpa } from '$lib/defaultGpa';
import { isLandingTab } from '$lib/landing';
import { isTheme } from '$lib/themes';

// only known fields get merged in, no free-form blob from the client
export const POST = api(async (event) => {
	const ctx = requireSession(event);
	await enforce(event, `settings:${ctx.user.id}`, 30, 900);
	const b = await readJson<{
		autoCheck: unknown;
		whatsNew: unknown;
		tutorialVersion: unknown;
		theme: unknown;
		landingTab: unknown;
		defaultGpa: unknown;
	}>(event);
	const current = await event.locals.services.accounts.getSettings(ctx);
	const next = { ...current };
	if (typeof b.autoCheck === 'boolean') next.autoCheck = b.autoCheck;
	if (typeof b.whatsNew === 'boolean') next.whatsNew = b.whatsNew;
	if (typeof b.tutorialVersion === 'number') next.tutorialVersion = b.tutorialVersion;
	if (isTheme(b.theme)) next.theme = b.theme;
	if (isLandingTab(b.landingTab)) next.landingTab = b.landingTab;
	if (isDefaultGpa(b.defaultGpa)) next.defaultGpa = b.defaultGpa;
	await event.locals.services.accounts.putSettings(ctx, next);
	return json({ settings: next });
});
