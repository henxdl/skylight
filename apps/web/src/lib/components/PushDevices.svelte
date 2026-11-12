<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script module lang="ts">
	let uid = 0;
</script>

<script lang="ts">
	// push settings for this device, plus every device getting them with a remove button each
	import type { PushDevice } from '@skylight/core';
	import { cubicOut } from 'svelte/easing';
	import { slide } from 'svelte/transition';
	import Toggle from '$lib/components/Toggle.svelte';
	import { fmtDate } from '$lib/derive';
	import { ms } from '$lib/motion';
	import {
		currentSubscription,
		disablePush,
		enablePush,
		needsHomeScreen,
		PushBlockedError,
		pushDevices,
		pushSupported,
		removePushDevice
	} from '$lib/push';
	import { app, apiCall } from '$lib/state.svelte';
	import { showToast } from '$lib/toast.svelte';

	let {
		onneedbg
	}: {
		// asked to turn on without the server key, the page owns the upgrade warning
		onneedbg?: () => void;
	} = $props();

	interface Devices {
		list: PushDevice[];
		thisDevice: boolean;
		failed: boolean;
	}

	const pushOk = pushSupported();
	const homeScreen = needsHomeScreen();
	const isAndroid = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
	const isIos = typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent);

	// push is only delivered by the background job, so it needs the second key (tier 2)
	const bgReady = $derived(app.account?.tier === 2 && app.features.backgroundSync);

	let st = $state<Devices | null>(null);
	let busy = $state<'' | 'push' | 'pushtest'>('');
	let seq = 0;
	let toggled = $state(false);
	const devsId = `push-devs-${++uid}`;

	// a granted permission matters too, a server row for a device that later blocked us delivers nothing
	const thisOn = $derived(
		bgReady && !!st?.thisDevice && pushOk && Notification.permission === 'granted'
	);

	const added = (t: number) => fmtDate(new Date(t).toLocaleDateString('en-CA'));

	async function refresh(ready: boolean) {
		const n = ++seq;
		let next: Devices;
		// tier 1 has no subscriptions server-side, a leftover browser one means nothing
		if (!ready) next = { list: [], thisDevice: false, failed: false };
		else
			try {
				const list = await pushDevices();
				next = { list, thisDevice: list.some((d) => d.thisDevice), failed: false };
			} catch {
				// offline: keep the last list, guess this device from the browser subscription
				const sub = await currentSubscription().catch(() => null);
				next = { list: st?.list ?? [], thisDevice: !!sub, failed: true };
			}
		if (n === seq) st = next;
	}

	$effect(() => {
		const ready = bgReady;
		if (app.features.pushPublicKey) void refresh(ready);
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

	async function remove(d: PushDevice) {
		if (d.thisDevice) return setPush(false);
		if (!st) return;
		// a refresh already in flight would bring the row back
		++seq;
		st = { ...st, list: st.list.filter((x) => x.id !== d.id) };
		try {
			await removePushDevice(d.id);
			showToast(`Removed ${d.label}.`);
			void app.refreshMe().catch(() => undefined);
		} catch (e) {
			if (st && !st.list.some((x) => x.id === d.id))
				st = { ...st, list: [...st.list, d].sort((x, y) => x.createdAt - y.createdAt) };
			showToast(e instanceof Error ? e.message : 'Could not remove that device.', 'warn');
		}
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
	</div>
{:else if !pushOk}
	<p class="faint fine">This browser can't receive push notifications.</p>
{:else}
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
{/if}

{#if pushOk && app.features.pushPublicKey && thisOn}
	<div class="acts" transition:slide={{ duration: toggled ? ms(260) : 0, easing: cubicOut }}>
		<button class="btn" type="button" onclick={testPush} disabled={!!busy}
			>{busy === 'pushtest' ? 'Sending…' : 'Send a test notification'}</button
		>
	</div>
{/if}

{#if bgReady && app.features.pushPublicKey && st}
	<div class="devs">
		<p class="dlab" id={devsId}>Devices getting notifications</p>
		{#if st.list.length === 0}
			<p class="fine faint">
				{st.failed ? "Couldn't load your devices. Check your connection." : 'No devices yet.'}
			</p>
		{:else}
			<ul aria-labelledby={devsId}>
				{#each st.list as d (d.id)}
					<li out:slide={{ duration: ms(200), easing: cubicOut }}>
						<span class="txt">
							<span class="name"
								>{d.label}{#if d.thisDevice}<span class="tag">This device</span>{/if}</span
							>
							<span class="when">Added {added(d.createdAt)}</span>
						</span>
						<button
							class="btn rm"
							type="button"
							onclick={() => remove(d)}
							disabled={d.thisDevice && !!busy}
							aria-label={`Remove ${d.label}${d.thisDevice ? ', this device' : ''}`}
							>{d.thisDevice && busy === 'push' ? 'Removing…' : 'Remove'}</button
						>
					</li>
				{/each}
			</ul>
		{/if}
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

	.acts {
		display: flex;
		gap: 8px;
		margin-top: 10px;
		flex-wrap: wrap;
	}

	.devs { margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--border); }
	.dlab { margin: 0 0 4px; font-size: 0.84rem; font-weight: 500; color: var(--text); }
	.devs ul { margin: 0; padding: 0; list-style: none; }
	.devs li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 6px 0;
	}
	.devs li + li { border-top: 1px solid var(--border); }
	.txt { display: flex; flex-direction: column; min-width: 0; }
	.name { font-size: 0.88rem; color: var(--text); overflow-wrap: anywhere; }
	.when { font-size: 0.78rem; color: var(--text-3); }
	.tag {
		display: inline-block;
		margin-left: 8px;
		padding: 1px 8px;
		border: 1px solid var(--border);
		border-radius: 999px;
		font-size: 0.72rem;
		color: var(--text-2);
		vertical-align: 1px;
	}
	.rm { flex: none; min-width: 44px; min-height: 44px; }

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
