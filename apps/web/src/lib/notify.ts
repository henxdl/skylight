// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
import { summarize, type ChangeSet } from '@skylight/core';
import { appHref } from './site';

export { describeEvent, fmtDelta, summarize } from '@skylight/core';

export const desktopSupported = () => typeof Notification !== 'undefined';

export function showDesktop(set: ChangeSet): void {
	if (!desktopSupported() || Notification.permission !== 'granted') return;
	try {
		const { title, body } = summarize(set);
		const to = set.events.every((e) => e.type === 'message') ? '/app/inbox' : '/app/activity';
		const n = new Notification(title, { body, tag: 'skylight-changes', icon: '/app/icons/icon-192.png' });
		n.onclick = () => {
			window.focus();
			location.assign(appHref(location.hostname, to));
		};
	} catch {
		// some browsers only allow notifications from a service worker
	}
}
