// Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE.
import type { PushDevice } from '@skylight/core';
import { trackPushPermission } from './analytics';
import { apiCall } from './state.svelte';

const SW_URL = '/app/sw.js';
const SW_SCOPE = '/app/';
// a hung step (permission prompt, stalled worker, dead fetch) would leave the settings busy-guard stuck
const STEP_TIMEOUT = 15_000;

export const pushSupported = (): boolean =>
	typeof navigator !== 'undefined' &&
	'serviceWorker' in navigator &&
	'PushManager' in window &&
	'Notification' in window;

function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
	const s =
		b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64url.length % 4)) % 4);
	const bin = atob(s);
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
	return out;
}

// no exposed key counts as a match, so it does not churn
function sameKey(have: ArrayBuffer | null, want: Uint8Array<ArrayBuffer>): boolean {
	if (!have) return true;
	const a = new Uint8Array(have);
	return a.length === want.length && a.every((v, i) => v === want[i]);
}

function withTimeout<T>(p: Promise<T>, label: string): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		const t = setTimeout(
			() => reject(new Error(`${label} took too long. Check your connection and try again.`)),
			STEP_TIMEOUT
		);
		p.then(
			(v) => {
				clearTimeout(t);
				resolve(v);
			},
			(e) => {
				clearTimeout(t);
				reject(e);
			}
		);
	});
}

async function registration(): Promise<ServiceWorkerRegistration> {
	const reg = await withTimeout(
		navigator.serviceWorker.register(SW_URL, { scope: SW_SCOPE }),
		'Setting up notifications'
	);
	// not serviceWorker.ready: it only resolves for a scope holding the current page, and on
	// app.<domain> pages live outside /app/, so it never settled
	const sw = reg.active ? null : (reg.installing ?? reg.waiting);
	if (sw)
		await withTimeout(
			new Promise<void>((resolve, reject) => {
				const check = () => {
					if (sw.state === 'activated') resolve();
					else if (sw.state === 'redundant') reject(new Error('Could not start the notification worker.'));
				};
				sw.addEventListener('statechange', check);
				check();
			}),
			'Setting up notifications'
		);
	return reg;
}

export async function currentSubscription(): Promise<PushSubscription | null> {
	if (!pushSupported()) return null;
	const reg = await navigator.serviceWorker.getRegistration(SW_SCOPE);
	return reg ? reg.pushManager.getSubscription() : null;
}

// the server marks this device, other endpoints only come back as opaque ids
export async function pushDevices(): Promise<PushDevice[]> {
	const sub = await currentSubscription().catch(() => null);
	const r = await withTimeout(
		apiCall<{ devices: PushDevice[] }>('POST', '/app/api/push/devices', { endpoint: sub?.endpoint ?? null }),
		'Checking your devices'
	);
	return r.devices;
}

export async function removePushDevice(id: string): Promise<void> {
	await withTimeout(apiCall('POST', '/app/api/push/remove', { id }), 'Removing the device');
}

// iphone and ipad only deliver web push to a home-screen app, a safari tab can't subscribe at all
export function needsHomeScreen(): boolean {
	if (typeof navigator === 'undefined') return false;
	// ipados reports itself as a mac, touch points give it away
	const ios =
		/iPad|iPhone|iPod/.test(navigator.userAgent) ||
		(/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
	if (!ios) return false;
	const standalone =
		matchMedia('(display-mode: standalone)').matches ||
		(navigator as Navigator & { standalone?: boolean }).standalone === true;
	return !standalone;
}

export class PushBlockedError extends Error {
	override readonly name = 'PushBlockedError';
}

export async function enablePush(publicKey: string): Promise<void> {
	if (!pushSupported()) throw new Error('This browser does not support push notifications.');
	const perm =
		Notification.permission === 'granted'
			? 'granted'
			: await withTimeout(Notification.requestPermission(), 'Waiting for the notification prompt');
	trackPushPermission(perm);
	if (perm !== 'granted')
		throw new PushBlockedError(
			'Notifications are blocked. Allow them for this site in your browser settings.'
		);

	const reg = await registration();
	let old = await withTimeout(reg.pushManager.getSubscription(), 'Setting up notifications');
	// a subscription made under another vapid key is refused by the push service for good (403)
	if (old && !sameKey(old.options.applicationServerKey, keyBytes(publicKey))) {
		await old.unsubscribe().catch(() => undefined);
		old = null;
	}
	const sub =
		old ??
		(await withTimeout(
			reg.pushManager.subscribe({
				userVisibleOnly: true,
				applicationServerKey: keyBytes(publicKey)
			}),
			'Setting up notifications'
		));
	await withTimeout(
		apiCall('POST', '/app/api/push/subscribe', sub.toJSON()),
		'Saving your subscription'
	);
}

export async function disablePush(): Promise<void> {
	const sub = await currentSubscription();
	if (!sub) return;
	// the server copy has to go first and its failure has to show, a swallowed error left this device registered while the toggle said off
	await withTimeout(
		apiCall('POST', '/app/api/push/unsubscribe', { endpoint: sub.endpoint }),
		'Turning off notifications'
	);
	await sub.unsubscribe().catch(() => undefined);
}
