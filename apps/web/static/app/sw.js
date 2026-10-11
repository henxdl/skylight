// Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE.
/*
 * Skylight service worker: does one job, showing push notifications.
 *
 * It has no fetch handler and caches nothing, so it can never serve stale grades or touch the
 * network path. The payload is JSON built by the server: { title, body, url, tag }.
 */

const ANDROID = /android/i.test(self.navigator.userAgent);

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
	let msg = { title: 'Skylight', body: 'You have an update.', url: '/app/activity', tag: 'skylight' };
	try {
		if (event.data) msg = { ...msg, ...event.data.json() };
	} catch {
		/* not JSON: fall back to the generic message */
	}
	// Browsers require every push to show a notification (userVisibleOnly), so always show one.
	event.waitUntil(
		self.registration.showNotification(msg.title, {
			body: msg.body,
			tag: msg.tag,
			// Status-bar glyph. Android masks it to its alpha channel, so it must be a monochrome PNG.
			badge: '/app/icons/badge-96.png',
			// Android already draws the badge beside the site name, a large icon too put the logo twice on one notification.
			...(ANDROID ? {} : { icon: '/app/icons/icon-192.png' }),
			// Only same-origin paths are ever opened.
			data: { url: typeof msg.url === 'string' && msg.url.startsWith('/app/') ? msg.url : '/app/activity' }
		})
	);
});

self.addEventListener('notificationclick', (event) => {
	event.notification.close();
	// on app.<domain> the app is the root, so the /app prefix comes off
	let path = event.notification.data?.url ?? '/app/activity';
	if (self.location.hostname.startsWith('app.')) path = path.replace(/^\/app(?=\/|$)/, '') || '/';
	const target = new URL(path, self.location.origin).href;
	event.waitUntil(
		(async () => {
			const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
			for (const w of windows) {
				if (new URL(w.url).origin === self.location.origin) {
					await w.focus();
					if ('navigate' in w) await w.navigate(target).catch(() => undefined);
					return;
				}
			}
			await self.clients.openWindow(target);
		})()
	);
});
