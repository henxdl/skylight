import { apiCall } from './state.svelte';

const SW_URL = '/app/sw.js';
const SW_SCOPE = '/app/';

export const pushSupported = (): boolean =>
	typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
	const s = b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64url.length % 4)) % 4);
	const bin = atob(s);
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
	return out;
}

async function registration(): Promise<ServiceWorkerRegistration> {
	await navigator.serviceWorker.register(SW_URL, { scope: SW_SCOPE });
	return navigator.serviceWorker.ready;
}

export async function currentSubscription(): Promise<PushSubscription | null> {
	if (!pushSupported()) return null;
	const reg = await navigator.serviceWorker.getRegistration(SW_SCOPE);
	return reg ? reg.pushManager.getSubscription() : null;
}

export async function enablePush(publicKey: string): Promise<void> {
	if (!pushSupported()) throw new Error('This browser does not support push notifications.');
	const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
	if (perm !== 'granted') throw new Error('Notifications are blocked. Allow them for this site in your browser settings.');

	const reg = await registration();
	const sub =
		(await reg.pushManager.getSubscription()) ??
		(await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
	await apiCall('POST', '/app/api/push/subscribe', sub.toJSON());
}

export async function disablePush(): Promise<void> {
	const sub = await currentSubscription();
	if (!sub) return;
	await apiCall('POST', '/app/api/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => undefined);
	await sub.unsubscribe().catch(() => undefined);
}
