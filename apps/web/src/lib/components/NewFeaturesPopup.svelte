<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	// one-time roundup of hiding the gpa and the exam what-if, signed-in accounts only
	import { backOut, cubicIn } from 'svelte/easing';
	import { goto } from '$app/navigation';
	import Icon from '$lib/components/Icon.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { ms } from '$lib/motion';
	import { app } from '$lib/state.svelte';

	let done = $state(false);
	const cur = $derived(!done && app.popup === 'new-features');

	const ITEMS: ReadonlyArray<{ icon: 'eye' | 'spark'; txt: string }> = [
		{ icon: 'eye', txt: 'You can hide your GPA now, under Privacy.' },
		{ icon: 'spark', txt: 'And you can try out a semester exam score in any class.' }
	];

	$effect(() => {
		if (done || !app.account || app.newFeaturesSeen || app.tutorialOpen) return;
		if (app.popup !== 'new-features') app.claimPopup('new-features');
	});

	function pop(_node: Element) {
		return {
			duration: ms(380),
			easing: backOut,
			css: (t: number, u: number) =>
				`opacity: ${Math.min(1, t * 2)}; transform: translateY(${u * 22}px) scale(${0.88 + 0.12 * t})`
		};
	}
	function away(_node: Element) {
		return {
			duration: ms(200),
			easing: cubicIn,
			css: (t: number, u: number) =>
				`opacity: ${t}; transform: translateY(${u * 10}px) scale(${0.96 + 0.04 * t})`
		};
	}

	function close() {
		if (!cur) return;
		done = true;
		app.markNewFeaturesSeen();
		app.releasePopup('new-features');
	}
	function takeMe() {
		close();
		void goto('/app/settings?s=privacy#hidegpa');
	}
</script>

{#if cur}
	<Sheet
		onclose={close}
		labelledby="nf-title"
		describedby="nf-body"
		z={41}
		backMs={240}
		gap="14px"
		enter={pop}
		leave={away}
	>
		<div class="head">
			<span class="badge" aria-hidden="true"><Icon name="spark" size={18} /></span>
			<div class="ttl"><h2 id="nf-title">New in Skylight</h2></div>
			<button class="close" type="button" onclick={close} aria-label="Close"
				><Icon name="x" size={18} /></button
			>
		</div>
		<ul class="body" id="nf-body">
			{#each ITEMS as it (it.icon)}
				<li><span class="ico" aria-hidden="true"><Icon name={it.icon} size={15} /></span>{it.txt}</li>
			{/each}
		</ul>
		<div class="actions">
			<button class="btn" type="button" onclick={close}>Got it</button>
			<button class="btn primary" type="button" onclick={takeMe}>Take me to settings</button>
		</div>
	</Sheet>
{/if}

<style>
	.head {
		display: flex;
		align-items: flex-start;
		gap: 12px;
	}
	.badge {
		display: grid;
		place-items: center;
		flex: none;
		width: 36px;
		height: 36px;
		border-radius: 999px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		color: var(--text-2);
	}
	.ttl {
		flex: 1;
		min-width: 0;
		align-self: center;
	}
	h2 {
		margin: 0;
		font-size: var(--fs-md);
		line-height: 1.3;
		overflow-wrap: anywhere;
	}
	.close {
		display: grid;
		place-items: center;
		flex: none;
		width: 32px;
		height: 32px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: 999px;
		color: var(--text-2);
		cursor: pointer;
		transition: color 0.2s ease;
	}
	.close:hover {
		color: var(--text);
	}
	.body {
		margin: 0;
		padding: 0;
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 10px;
		overflow-wrap: anywhere;
		line-height: 1.5;
	}
	li { display: flex; gap: 10px; align-items: flex-start; }
	.ico { flex: none; display: grid; place-items: center; height: 1.5em; color: var(--text-3); }
	.actions {
		margin-top: auto;
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		flex-wrap: wrap;
	}
	@media (max-width: 760px) {
		.close {
			display: none;
		}
	}
</style>
