<script lang="ts">
	import { tick } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import { briefEvent } from '@skylight/core';
	import Icon from '$lib/components/Icon.svelte';
	import { gradeColor } from '$lib/color';
	import { fmtPct, timeAgo } from '$lib/derive';
	import { ms } from '$lib/motion';
	import { app } from '$lib/state.svelte';

	const open = $derived(app.whatsNewOpen && !app.tutorialOpen);

	const rows = $derived(
		app.arrivals
			.flatMap((set) => set.events.map((e) => ({ at: set.at, ...briefEvent(e) })))
			.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
	);
	const shown = $derived(rows.slice(0, 6));
	const more = $derived(rows.length - shown.length);

	let panel = $state<HTMLDivElement | null>(null);
	let opener: HTMLElement | null = null;

	function close() {
		app.closeWhatsNew();
		// closing this is the one place guests who never visit the activity page mark things seen
		app.markSeen();
		opener?.focus();
		opener = null;
	}

	function onKeydown(e: KeyboardEvent) {
		if (open && e.key === 'Escape') close();
	}

	$effect(() => {
		if (!open) return;
		opener = document.activeElement as HTMLElement | null;
		void tick().then(() => panel?.focus());
	});
</script>

<svelte:window onkeydown={onKeydown} />

{#if open}
	<div class="popup-backdrop" aria-hidden="true" transition:fade={{ duration: ms(200) }}></div>
	<div class="wrap">
		<div
			class="panel popup-surface"
			role="dialog"
			aria-modal="true"
			aria-labelledby="whatsnew-popup-title"
			bind:this={panel}
			tabindex="-1"
			transition:fly={{ y: 12, duration: ms(260), easing: cubicOut }}
		>
			<div class="head">
				<div>
					<h2 id="whatsnew-popup-title">What's new</h2>
					<p class="muted">
						{rows.length} change{rows.length === 1 ? '' : 's'} since your last visit
					</p>
				</div>
				<button class="close" type="button" onclick={close} aria-label="Close"
					><Icon name="x" size={18} /></button
				>
			</div>

			<ul class="list">
				{#each shown as n, i (n.at + n.title + i)}
					<li>
						<span class="t"><strong>{n.title}</strong><span class="line">{n.line}</span></span>
						<span class="move num">
							{#if n.before != null && n.after != null}
								<b style:color={gradeColor(n.after)}>{fmtPct(n.after)}</b>
							{/if}
						</span>
						<span class="when faint">{timeAgo(n.at)}</span>
					</li>
				{/each}
			</ul>
			{#if more > 0}<p class="faint more">and {more} more on the activity page</p>{/if}

			<div class="actions">
				<a class="btn" href="/app/activity" onclick={close}
					>All activity <Icon name="arrow" size={15} /></a
				>
				<button class="btn primary" type="button" onclick={close}>Got it</button>
			</div>
		</div>
	</div>
{/if}

<style>
	.wrap {
		position: fixed;
		inset: 0;
		z-index: 40;
		display: grid;
		place-items: center;
		padding: 24px;
	}
	.panel {
		width: min(440px, 100%);
		/* every popup shares this fixed height so they all take the same space, content scrolls inside */
		height: min(85vh, 760px);
		display: flex;
		flex-direction: column;
		padding: 20px 22px;
	}
	.panel:focus-visible { outline: 2px solid var(--text-3); outline-offset: 3px; }
	.head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
	}
	h2 { margin: 0; font-size: 1.1rem; }
	.head p { margin: 3px 0 0; font-size: 0.85rem; }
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
	}
	.close:hover { color: var(--text); }
	.list {
		list-style: none;
		margin: 14px 0 0;
		padding: 0;
		/* takes the slack in the fixed-height panel so the actions stay at the bottom */
		flex: 1 1 auto;
		min-height: 0;
		overflow-y: auto;
	}
	.list li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto auto;
		gap: 12px;
		align-items: center;
		padding: 10px 0;
		border-top: 1px solid var(--border);
	}
	.t {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.t strong { font-weight: 500; font-size: 0.92rem; }
	.line {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--text-2);
		font-size: 0.82rem;
	}
	.move { font-size: 0.9rem; }
	.when { font-size: 0.78rem; white-space: nowrap; }
	.more { margin: 8px 0 0; font-size: 0.82rem; }
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		margin-top: 16px;
		flex-wrap: wrap;
	}
	.actions .btn { padding: 8px 14px; font-size: 0.88rem; }
	/* same phone height as the bottom sheets */
	@media (max-width: 760px) {
		.panel { height: min(85dvh, calc(100dvh - 146px)); }
	}
</style>
