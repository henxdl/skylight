<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	// push settings for this device, a plain toggle when it's the only one, a this-device-only button once others have it on
	import { cubicOut } from 'svelte/easing';
	import { slide } from 'svelte/transition';
	import Toggle from '$lib/components/Toggle.svelte';
	import { ms } from '$lib/motion';
	import {
		currentSubscription,
		disablePush,
		enablePush,
		needsHomeScreen,
		PushBlockedError,
		pushDevices,
		pushSupported,
		type PushDevices
	} from '$lib/push';
	import { app, apiCall } from '$lib/state.svelte';
	import { showToast } from '$lib/toast.svelte';

	let {
		onneedbg
	}: {
		// asked to turn on without the server key, the page owns the upgrade warning
		onneedbg?: () => void;
	} = $props();

	const pushOk = pushSupported();
	const homeScreen = needsHomeScreen();
	const isAndroid = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
	const isIos = typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent);

	// push is only delivered by the background job, so it needs the second key (tier 2)
	const bgReady = $derived(app.account?.tier === 2 && app.features.backgroundSync);

	let st = $state<PushDevices | null>(null);
	let busy = $state<'' | 'push' | 'pushtest'>('');
	let seq = 0;
	let toggled = $state(false);

	// a granted permission matters too, a server row for a device that later blocked us delivers nothing
	const thisOn = $derived(
		bgReady && !!st?.thisDevice && pushOk && Notification.permission === 'granted'
	);
	const others = $derived(st?.others ?? 0);
	const plural = (n: number) => `${n} other device${n === 1 ? '' : 's'}`;

	async function refresh(ready: boolean) {
		const n = ++seq;
		let next: PushDevices;
		// tier 1 has no subscriptions server-side, a leftover browser one means nothing
		if (!ready) next = { thisDevice: false, others: 0 };
		else
			try {
				next = await pushDevices();
			} catch {
				// offline or slow: guess from the browser's own subscription and the count from /me
				const sub = await currentSubscription().catch(() => null);
				next = { thisDevice: !!sub, others: Math.max(0, app.pushDevices - (sub ? 1 : 0)) };
			}
		if (n === seq) st = next;
	}

	$effect(() => {
		const ready = bgReady;
		if (pushOk && app.features.pushPublicKey) void refresh(ready);
	});

	async function setPush(want: boolean) {
		if (busy) return;
		if (want && !bgReady) {
			if (onneedbg) onneedbg();
			else showToast('Push notifications are not available.', 'warn');
			return;
		}
		busy = 'push';
		toggled = true;
		try {
			if (want) {
				try {
					await enablePush(app.features.pushPublicKey!);
				} catch (e) {
					if (!(e instanceof PushBlockedError)) throw e;
					showToast(e.message, 'warn');
					return;
				}
				showToast('Notifications enabled for this device.');
			} else {
				await disablePush();
				showToast('Notifications disabled for this device.');
			}
			await Promise.all([refresh(bgReady), app.refreshMe()]);
		} catch (e) {
			showToast(e instanceof Error ? e.message : 'Something went wrong.', 'warn');
		} finally {
			busy = '';
		}
	}

	export function enable(): Promise<void> {
		return setPush(true);
	}

	async function testPush() {
		if (busy) return;
		busy = 'pushtest';
		try {
			await apiCall('POST', '/app/api/push/test', {});
			showToast('Test notification sent.');
		} catch (e) {
			showToast(e instanceof Error ? e.message : 'Something went wrong.', 'warn');
		} finally {
			busy = '';
		}
	}
</script>

{#if !app.features.pushPublicKey}
	<p class="faint fine">
		Push isn't set up on this server, so you'll see changes when you next open Skylight.
	</p>
{:else if homeScreen}
	<div class="ios">
		<p class="lab">Add Skylight to your Home Screen first</p>
		<p class="fine muted">
			iPhone and iPad only send notifications to web apps on the Home Screen (iOS 16.4 or newer),
			not to a browser tab.
		</p>
		<ol>
			<li>Tap the <em>Share</em> button in the toolbar.</li>
			<li>Choose <em>Add to Home Screen</em>.</li>
			<li>Open Skylight from the new icon and come back here to turn on notifications.</li>
		</ol>
		{#if bgReady && others > 0}<p class="fine faint">On for {plural(others)}.</p>{/if}
	</div>
{:else if !pushOk}
	<p class="faint fine">This browser can't receive push notifications.</p>
{:else if others === 0}
	<Toggle
		label="Push notifications"
		checked={thisOn}
		busy={busy === 'push' || (bgReady && st === null)}
		disabled={!!busy}
		onchange={setPush}
	>
		{#if bgReady}{thisOn
				? 'This device is getting notifications.'
				: "This device isn't getting notifications."} Sent when a background check finds a new grade,
			even with Skylight closed. Encrypted so the push service can't read it.{:else}Alerts you even
			when Skylight is closed. Turning it on adds a server key so the server can check for you.{/if}
	</Toggle>
{:else}
	<div class="multi">
		<div class="txt">
			<p class="lab">Push notifications</p>
			<p class="desc" aria-live="polite">
				On for {plural(others)}. {thisOn
					? 'This device is getting them too.'
					: "This device isn't getting them."}
			</p>
		</div>
		<button class="btn" type="button" onclick={() => setPush(!thisOn)} disabled={!!busy} aria-busy={busy === 'push' || undefined}
			>{busy === 'push'
				? thisOn
					? 'Turning off…'
					: 'Turning on…'
				: thisOn
					? 'Turn off for this device'
					: 'Turn on for this device'}</button
		>
	</div>
{/if}

{#if pushOk && app.features.pushPublicKey && thisOn}
	<div class="acts" transition:slide={{ duration: toggled ? ms(260) : 0, easing: cubicOut }}>
		<button class="btn" type="button" onclick={testPush} disabled={!!busy}
			>{busy === 'pushtest' ? 'Sending…' : 'Send a test notification'}</button
		>
	</div>
{/if}

<!-- the ios steps above already cover iphones that still need installing -->
{#if bgReady && app.features.pushPublicKey && !homeScreen}
	<div class="phone">
		<p class="plabel">Notifications on your phone</p>
		{#if isAndroid}
			<p>
				It works right in Chrome. Turn on push above and allow notifications when asked. Installing
				Skylight from the browser menu is optional.
			</p>
		{:else if !isIos}
			<p>Open this site on your phone to set up notifications.</p>
		{/if}
		<p class="faint">
			Skylight checks for new grades every 15 minutes and tells your phone the moment one posts,
			even with the browser closed.
		</p>
	</div>
{/if}

<style>
	.fine { font-size: 0.82rem; line-height: 1.5; }
	.fine, .ios p { margin: 0; }
	.lab { margin: 0; font-size: 0.92rem; color: var(--text); }
	.desc { margin: 3px 0 0; font-size: 0.82rem; line-height: 1.45; color: var(--text-3); }

	.ios { display: flex; flex-direction: column; gap: 8px; }
	.ios ol {
		margin: 0;
		padding-left: 1.3em;
		font-size: 0.84rem;
		line-height: 1.5;
		color: var(--text-2);
	}
	.ios li + li { margin-top: 4px; }
	.ios em { font-style: normal; color: var(--text); }

	.multi {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		flex-wrap: wrap;
	}
	.txt { min-width: 0; flex: 1 1 200px; }

	.acts {
		display: flex;
		gap: 8px;
		margin-top: 10px;
		flex-wrap: wrap;
	}

	.phone {
		margin-top: 12px;
		padding-top: 10px;
		border-top: 1px solid var(--border);
		font-size: 0.84rem;
		line-height: 1.5;
		color: var(--text-2);
	}
	.phone .plabel { margin: 0; color: var(--text); font-weight: 500; }
	.phone p { margin: 8px 0 0; }
</style>
