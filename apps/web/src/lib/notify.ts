import { summarize, type ChangeSet } from '@skylight/core';

export { describeEvent, fmtDelta, summarize } from '@skylight/core';

export const desktopSupported = () => typeof Notification !== 'undefined';

export function showDesktop(set: ChangeSet): void {
	if (!desktopSupported() || Notification.permission !== 'granted') return;
	try {
		const { title, body } = summarize(set);
		console.log('desktop alert', title, set.events.length);
		const n = new Notification(title, { body, tag: 'skylight-changes', icon: '/favicon.svg' });
		n.onclick = () => {
			window.focus();
			location.assign('/app/activity');
		};
	} catch {
		// some browsers only allow notifications from a service worker
	}
}
