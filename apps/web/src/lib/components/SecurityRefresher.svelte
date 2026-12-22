<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	// the signup password explanation, shown once to accounts made before it existed
	import { backOut, cubicIn } from 'svelte/easing';
	import Icon from '$lib/components/Icon.svelte';
	import PasswordWhy from '$lib/components/PasswordWhy.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { ms } from '$lib/motion';
	import { app } from '$lib/state.svelte';

	const WAIT_S = 5;
	let done = $state(false);
	let wait = $state(WAIT_S);
	const cur = $derived(!done && app.popup === 'security' && app.securitySeen === false);

	// a brand new account is marked seen a moment after it loads, give the slot back if it was claimed first
	$effect(() => {
		if (app.securitySeen && app.popup === 'security') app.releasePopup('security');
	});

	$effect(() => {
		if (done || !app.account || app.securitySeen !== false || app.tutorialOpen) return;
		if (app.popup !== 'security') app.claimPopup('security');
	});

	$effect(() => {
		if (!cur) return;
		wait = WAIT_S;
		const t = setInterval(() => {
			wait = Math.max(0, wait - 1);
			if (wait === 0) clearInterval(t);
		}, 1000);
		return () => clearInterval(t);
	});

	function pop(_node: Element) {
		return { duration: ms(380), easing: backOut, css: (t: number, u: number) => `opacity: ${Math.min(1, t * 2)}; transform: translateY(${u * 22}px) scale(${0.88 + 0.12 * t})` };
	}
	function away(_node: Element) {
		return { duration: ms(200), easing: cubicIn, css: (t: number, u: number) => `opacity: ${t}; transform: translateY(${u * 10}px) scale(${0.96 + 0.04 * t})` };
	}

	function close() {
		if (!cur || wait > 0) return;
		done = true;
		void app.markSecuritySeen();
		app.releasePopup('security');
	}
</script>

{#if cur}
	<Sheet onclose={close} labelledby="sec-title" describedby="sec-body" z={41} backMs={240} gap="14px" enter={pop} leave={away}>
		<div class="head">
			<span class="badge" aria-hidden="true"><Icon name="lock" size={17} /></span>
			<div class="ttl"><h2 id="sec-title">A refresher on our security policies</h2></div>
		</div>
		<div class="body" id="sec-body"><PasswordWhy /></div>
		<button class="btn primary block" type="button" disabled={wait > 0} onclick={close}>{wait > 0 ? `I understand (${wait})` : 'I understand'}</button>
	</Sheet>
{/if}

<style>
	.head { display: flex; align-items: center; gap: 12px; }
	.badge { display: grid; place-items: center; flex: none; width: 36px; height: 36px; border-radius: 999px; background: var(--surface-2); border: 1px solid var(--border); color: var(--text-2); }
	.ttl { flex: 1; min-width: 0; }
	h2 { margin: 0; font-size: var(--fs-md); line-height: 1.3; }
	.body { display: flex; flex-direction: column; gap: 12px; }
</style>
