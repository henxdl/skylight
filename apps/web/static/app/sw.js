// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
/*
 * Skylight service worker: shows push notifications and keeps an offline app shell.
 *
 * It only caches things that are the same for every user: hashed build files, icons, the
 * manifest and the /app HTML shell (rendered client-side, so it holds no user data). Grades
 * never pass through here; nothing under /app/api/ and no non-GET request is ever cached.
 * The push payload is JSON built by the server: { title, body, url, tag, at }.
 */

const ANDROID = /android/i.test(self.navigator.userAgent);
const CACHE = 'skylight-shell-v1';
const SHELL = '/app';
const STAMP = 'x-skylight-cached';
const STATIC = new Set(['/app/manifest.webmanifest', '/favicon.svg']);

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) =>
	event.waitUntil(
		(async () => {
			for (const k of await self.caches.keys())
				if (k.startsWith('skylight-') && k !== CACHE) await self.caches.delete(k);
			await self.clients.claim();
		})()
	)
);

// Same mapping as appPath in lib/site.ts: on app.<domain> the app is the root.
function appPath(url) {
	if (!url.hostname.toLowerCase().startsWith('app.')) return url.pathname;
	if (url.pathname === '/app' || url.pathname.startsWith('/app/')) return url.pathname;
	return url.pathname === '/' ? '/app' : `/app${url.pathname}`;
}

function stamped(res, body) {
	const headers = new self.Headers(res.headers);
	headers.set(STAMP, String(Date.now()));
	return new Response(body, { status: res.status, statusText: res.statusText, headers });
}

const assetsIn = (html) => new Set(html.match(/\/_app\/immutable\/[^"'`\s)]+/g) ?? []);

// Old build files go one deploy late, so lazy chunks of the build still running stay put.
async function keepShell(res) {
	const html = await res.text();
	const cache = await self.caches.open(CACHE);
	const old = await cache.match(SHELL);
	await cache.put(SHELL, stamped(res, html));
	const refs = assetsIn(html);
	const before = old ? assetsIn(await old.text()) : new Set();
	if (old && refs.size === before.size && [...refs].every((p) => before.has(p))) return;
	const cutoff = Number(old?.headers.get(STAMP)) || 0;
	for (const req of await cache.keys()) {
		const path = new URL(req.url).pathname;
		if (!path.startsWith('/_app/immutable/') || refs.has(path)) continue;
		const hit = await cache.match(req);
		if ((Number(hit?.headers.get(STAMP)) || 0) < cutoff) await cache.delete(req);
	}
	for (const p of refs)
		if (!(await cache.match(p))) await fetchInto(cache, new Request(p)).catch(() => undefined);
}

async function fetchInto(cache, req) {
	const res = await fetch(req);
	if (res.ok && res.type === 'basic')
		await cache.put(req, stamped(res, await res.clone().arrayBuffer()));
	return res;
}

async function navigate(event) {
	try {
		const res = await fetch(event.request);
		if (
			res.ok &&
			res.type === 'basic' &&
			(res.headers.get('content-type') ?? '').includes('text/html')
		)
			event.waitUntil(keepShell(res.clone()).catch(() => undefined));
		return res;
	} catch (e) {
		const hit = await (await self.caches.open(CACHE)).match(SHELL);
		if (hit) return hit;
		throw e;
	}
}

async function immutable(event) {
	const cache = await self.caches.open(CACHE);
	return (await cache.match(event.request)) ?? fetchInto(cache, event.request);
}

// Icons and the manifest keep their names across deploys, so the cached copy is refreshed behind it.
async function refreshed(event) {
	const cache = await self.caches.open(CACHE);
	const hit = await cache.match(event.request);
	const next = fetchInto(cache, event.request);
	if (!hit) return next;
	event.waitUntil(next.catch(() => undefined));
	return hit;
}

self.addEventListener('fetch', (event) => {
	const req = event.request;
	if (req.method !== 'GET') return;
	const url = new URL(req.url);
	if (url.origin !== self.location.origin) return;
	const path = appPath(url);
	if (path === '/app/api' || path.startsWith('/app/api/')) return;
	if (req.mode === 'navigate') {
		if (path === '/app' || path.startsWith('/app/')) event.respondWith(navigate(event));
	} else if (url.pathname.startsWith('/_app/immutable/')) event.respondWith(immutable(event));
	else if (url.pathname.startsWith('/app/icons/') || STATIC.has(url.pathname))
		event.respondWith(refreshed(event));
});

self.addEventListener('push', (event) => {
	let msg = {
		title: 'Skylight',
		body: 'You have an update.',
		url: '/app/activity',
		tag: 'skylight'
	};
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
			data: {
				url: typeof msg.url === 'string' && msg.url.startsWith('/app/') ? msg.url : '/app/activity',
				at: typeof msg.at === 'number' ? msg.at : null
			}
		})
	);
});

// Only the time from the new grade to the tap is sent, bucketed on the server. Do Not Track skips it.
async function countClick(ms) {
	const nav = self.navigator;
	if (nav.globalPrivacyControl === true || nav.doNotTrack === '1') return;
	const detail = `click:${ms === null ? '' : Math.round(ms)}`;
	await fetch('/app/api/event', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ events: [{ type: 'push', detail }] })
	}).catch(() => undefined);
}

self.addEventListener('notificationclick', (event) => {
	event.notification.close();
	// on app.<domain> the app is the root, so the /app prefix comes off
	let path = event.notification.data?.url ?? '/app/activity';
	if (self.location.hostname.startsWith('app.')) path = path.replace(/^\/app(?=\/|$)/, '') || '/';
	const target = new URL(path, self.location.origin).href;
	const at = event.notification.data?.at;
	event.waitUntil(countClick(typeof at === 'number' ? Math.max(0, Date.now() - at) : null));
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
