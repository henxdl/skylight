<script lang="ts">
	import Toggle from '$lib/components/Toggle.svelte';
	import { applyTheme, readTheme, type Theme } from '$lib/theme';
	import { desktopSupported } from '$lib/notify';
	import { currentSubscription, disablePush, enablePush, pushSupported } from '$lib/push';
	import { app } from '$lib/state.svelte';

	let theme = $state<Theme>('light');
	let denied = $state(false);
	let pushOn = $state(false);
	let busy = $state('');
	let msg = $state('');
	// iphones only allow push to a home-screen web app, never to a plain safari tab
	const isIos = typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent);
	const installed = typeof matchMedia !== 'undefined' && matchMedia('(display-mode: standalone)').matches;

	$effect(() => {
		theme = readTheme();
		denied = desktopSupported() && Notification.permission === 'denied';
		if (pushSupported()) currentSubscription().then((s) => (pushOn = !!s && Notification.permission === 'granted'));
	});

	function setTheme(t: Theme) {
		theme = t;
		applyTheme(t);
	}

	async function togglePush(want: boolean) {
		busy = 'push';
		msg = '';
		try {
			if (want) await enablePush(app.features.pushPublicKey!);
			else await disablePush();
			pushOn = want;
		} catch (e) {
			msg = e instanceof Error ? e.message : 'Something went wrong.';
		} finally {
			busy = '';
		}
	}
</script>

<h1>Settings</h1>

<section class="card">
	<h2>Appearance</h2>
	<div class="seg">
		{#each [['light', 'Light'], ['dark', 'Dark']] as [v, label] (v)}
			<button class="btn" class:primary={theme === v} onclick={() => setTheme(v as Theme)}>{label}</button>
		{/each}
	</div>
</section>

<section class="card">
	<h2>Notifications</h2>
	<Toggle label="Desktop notifications" checked={app.desktopAlerts} disabled={!desktopSupported() || denied} onchange={(v) => app.setDesktopAlerts(v)}>
		Shown when a check finds changes while this tab is in the background.
	</Toggle>
	{#if pushSupported()}
		<Toggle label="Push notifications" checked={pushOn} busy={busy === 'push'} onchange={togglePush}>
			Sent to this browser when a new grade posts, even with the tab closed.
		</Toggle>
	{:else if isIos && !installed}
		<p class="muted">Add Skylight to your Home Screen first, then open it from the icon to turn push on.</p>
	{/if}
	{#if msg}<p class="err" role="alert">{msg}</p>{/if}
	<Toggle label="Remember my last sync on this device" checked={app.remember} onchange={(v) => app.setRemember(v)}>
		Lets Skylight spot changes between visits. Stores your grades in this browser, never your password.
	</Toggle>
</section>

<style>
	section { margin-bottom: 16px; max-width: 640px; }
	.seg { display: flex; gap: 8px; }
</style>
