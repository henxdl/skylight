<script lang="ts">
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import { briefEvent } from '@skylight/core';
	import Icon from '$lib/components/Icon.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { gradeColor } from '$lib/color';
	import { fmtPct, timeAgo } from '$lib/derive';
	import { ms } from '$lib/motion';
	import { trackPopup } from '$lib/analytics';
	import { app } from '$lib/state.svelte';

	$effect(() => {
		if (!app.whatsNewOpen || app.popup === 'whatsnew') return;
		if (app.popupSpent) app.closeWhatsNew();
		else app.claimPopup('whatsnew');
	});
	const open = $derived(app.whatsNewOpen && app.popup === 'whatsnew');

	const rows = $derived(
		app.arrivals
			.flatMap((set) => set.events.map((e) => ({ at: set.at, ...briefEvent(e) })))
			.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
	);
	const shown = $derived(rows.slice(0, 6));
	const more = $derived(rows.length - shown.length);

	const rise = (node: Element) => fly(node, { y: 12, duration: ms(260), easing: cubicOut });

	function close() {
		trackPopup('whatsnew', 'dismiss');
		app.closeWhatsNew();
		app.markSeen();
	}
</script>

{#if open}
	<Sheet onclose={close} labelledby="whatsnew-popup-title" backMs={200} enter={rise} leave={rise}>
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
					<span class="when faint">{timeAgo(n.at, app.clock)}</span>
				</li>
			{/each}
		</ul>
		{#if more > 0}<p class="faint more">and {more} more on the activity page</p>{/if}

		<div class="actions">
			<a class="btn" href="/app/activity" onclick={() => { trackPopup('whatsnew', 'act'); close(); }}>All activity <Icon name="arrow" size={15} /></a>
			<button class="btn primary" type="button" onclick={close}>Got it</button>
		</div>
	</Sheet>
{/if}

<style>
	.head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
	h2 { margin: 0; font-size: var(--fs-md); }
	.head p { margin: 3px 0 0; font-size: var(--fs-sm); }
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
	.list { list-style: none; margin: 14px 0 0; padding: 0; }
	.list li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto auto;
		gap: 12px;
		align-items: center;
		padding: 10px 0;
		border-top: 1px solid var(--border);
	}
	.t { display: flex; flex-direction: column; min-width: 0; }
	.t strong { font-weight: 500; font-size: var(--fs-base); }
	.line {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--text-2);
		font-size: var(--fs-sm);
	}
	.move { font-size: var(--fs-base); }
	.when { font-size: var(--fs-sm); white-space: nowrap; }
	.more { margin: 8px 0 0; font-size: var(--fs-sm); }
	.actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; flex-wrap: wrap; }
	.actions .btn { padding: 8px 14px; font-size: var(--fs-base); }
	@media (max-width: 760px) {
		.close { display: none; }
	}
</style>
