<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	// overall what-if button + popup, type a percent per class and the semester grades follow
	import { tick } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import { countsInGpa } from '@skylight/core';
	import Icon from '$lib/components/Icon.svelte';
	import PctInput from '$lib/components/PctInput.svelte';
	import { gradeColor } from '$lib/color';
	import { courseGrade, fmtPct, prettyCourse } from '$lib/derive';
	import { ms } from '$lib/motion';
	import { app } from '$lib/state.svelte';

	let { open = $bindable(false) }: { open?: boolean } = $props();

	let panel = $state<HTMLDivElement | null>(null);
	let opener: HTMLElement | null = null;
	function show(e: MouseEvent) {
		opener = e.currentTarget as HTMLElement;
		open = true;
		void tick().then(() => panel?.focus());
	}
	function close() {
		open = false;
		opener?.focus();
		opener = null;
	}
	function onKeydown(e: KeyboardEvent) {
		if (open && e.key === 'Escape') close();
	}
	// a sticky or transformed header would trap the fixed popup in its stacking context, so move it to body
	function portal(node: HTMLElement) {
		document.body.appendChild(node);
		return { destroy: () => node.remove() };
	}

	const WI_COLS = ['NW1', 'NW2', 'SE1', 'S1', 'NW3', 'NW4', 'SE2', 'S2'] as const;
	// phones stack each class as a card with its two semesters, the 9-column table doesn't fit
	const HALVES = [
		{ label: 'Fall', ids: ['NW1', 'NW2', 'SE1', 'S1'] },
		{ label: 'Spring', ids: ['NW3', 'NW4', 'SE2', 'S2'] }
	] as const;
	const colLabel = (id: string): string => (id.startsWith('SE') ? 'Exam' : id === 'S1' || id === 'S2' ? 'Sem' : id);
	const rows = $derived(
		(app.snapshot?.courses ?? []).filter((c) => countsInGpa(c, app.gpaCfg)).map((c) => {
			const base = (id: string): number | null =>
				id.startsWith('SE') ? (c.grid[id]?.percent ?? null) : courseGrade(c, id, app.whatIf[c.id]);
			return { c, base };
		})
	);
</script>

<svelte:window onkeydown={onKeydown} />

<button class="btn wibtn" type="button" onclick={show}>
	What-if{#if app.hasOverall()}<i class="wion" aria-hidden="true"></i>{/if}
</button>

{#if open}
	<div use:portal>
		<div class="popup-backdrop" aria-hidden="true" onclick={close} transition:fade={{ duration: ms(200) }}></div>
		<!-- the wrap covers the backdrop, so a click on its own padding is the outside click -->
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -- escape closes it from the window keydown -->
		<div class="wrap" onclick={(e) => e.target === e.currentTarget && close()}>
			<div
				class="panel popup-surface"
				role="dialog"
				aria-modal="true"
				aria-labelledby="wi-popup-title"
				bind:this={panel}
				tabindex="-1"
				transition:fly={{ y: 16, duration: ms(260), easing: cubicOut }}
			>
				<div class="phead">
					<div>
						<h2 id="wi-popup-title">What-if</h2>
						<p class="faint small sub">
							Type a nine-weeks or exam grade and the semester grades and GPA update. Nothing is saved.
						</p>
					</div>
					<button class="close" type="button" onclick={close} aria-label="Close"><Icon name="x" size={18} /></button>
				</div>
				<div class="wiscroll">
					<div class="wilist">
						{#each rows as r (r.c.id)}
							<section class="wicard" aria-label={prettyCourse(r.c.name)}>
								<h3 class="winame">{prettyCourse(r.c.name)}</h3>
								{#each HALVES as half (half.label)}
									<div class="wihalf">
										<span class="wihl">{half.label}</span>
										<div class="wigrid">
											{#each half.ids as id (id)}
												<div class="wicell" class:sem={id === 'S1' || id === 'S2'}>
													<span class="wicl">{colLabel(id)}</span>
													{#if id === 'S1' || id === 'S2'}
														{@const v = courseGrade(r.c, id, app.whatIf[r.c.id], app.overall[r.c.id])}
														{@const was = courseGrade(r.c, id, app.whatIf[r.c.id])}
														<strong class="num wisem" class:moved={v != null && was != null && Math.abs(v - was) >= 0.005} style:color={gradeColor(v)}>{fmtPct(v)}</strong>
													{:else}
														<PctInput
															label="{prettyCourse(r.c.name)} {id}"
															value={app.overall[r.c.id]?.[id] ?? r.base(id)}
															onchange={(v) => app.setOverall(r.c.id, id, v)}
														/>
													{/if}
												</div>
											{/each}
										</div>
									</div>
								{/each}
							</section>
						{/each}
					</div>
					<table class="witbl">
						<thead>
							<tr>
								<th>Class</th>
								{#each WI_COLS as id (id)}<th class="r" class:sem={id.startsWith('S') && !id.startsWith('SE')}>{id}</th>{/each}
							</tr>
						</thead>
						<tbody>
							{#each rows as r (r.c.id)}
								<tr>
									<td class="cname">{prettyCourse(r.c.name)}</td>
									{#each WI_COLS as id (id)}
										{#if id === 'S1' || id === 'S2'}
											{@const v = courseGrade(r.c, id, app.whatIf[r.c.id], app.overall[r.c.id])}
											{@const was = courseGrade(r.c, id, app.whatIf[r.c.id])}
											<td class="r num sem" class:moved={v != null && was != null && Math.abs(v - was) >= 0.005} style:color={gradeColor(v)}>{fmtPct(v)}</td>
										{:else}
											<td class="r">
												<PctInput
													label="{prettyCourse(r.c.name)} {id}"
													value={app.overall[r.c.id]?.[id] ?? r.base(id)}
													onchange={(v) => app.setOverall(r.c.id, id, v)}
												/>
											</td>
										{/if}
									{/each}
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				<div class="wifoot">
					<button class="btn" type="button" disabled={!app.hasOverall()} onclick={() => app.resetOverall()}><Icon name="reset" size={15} />Reset</button>
				</div>
			</div>
		</div>
	</div>
{/if}

<style>
	.wibtn {
		margin-left: 8px;
		padding: 5px 12px;
		font-size: 0.85rem;
		font-weight: 500;
		position: relative;
	}
	.wion {
		width: 6px;
		height: 6px;
		border-radius: 999px;
		background: var(--accent);
		position: absolute;
		top: 4px;
		right: 4px;
	}
	.wrap {
		position: fixed;
		inset: 0;
		z-index: 40;
		display: grid;
		place-items: center;
		padding: 24px;
	}
	.panel {
		width: min(1040px, 100%);
		/* every popup shares this fixed height so they all take the same space, content scrolls inside */
		height: min(85vh, 760px);
		display: flex;
		flex-direction: column;
		padding: 18px 20px;
	}
	.panel:focus-visible {
		outline: 2px solid var(--text-3);
		outline-offset: 3px;
	}
	.phead {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
		margin-bottom: 10px;
	}
	.phead h2 {
		margin: 0;
	}
	.sub {
		margin: 2px 0 0;
		font-size: 0.8rem;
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
	}
	.close:hover {
		color: var(--text);
	}
	.wiscroll {
		/* takes the slack in the fixed-height panel so the footer stays at the bottom */
		flex: 1 1 auto;
		min-height: 0;
		overflow: auto;
	}
	.witbl {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.9rem;
	}
	.witbl th {
		position: sticky;
		top: 0;
		background: var(--surface);
		color: var(--text-3);
		font-size: 0.78rem;
		font-weight: 500;
		text-align: left;
		padding: 0 6px 8px;
		z-index: 1;
	}
	.witbl th.r,
	.witbl td.r {
		text-align: right;
	}
	.witbl td {
		padding: 4px 6px;
		border-top: 1px solid var(--border);
		white-space: nowrap;
	}
	.witbl .cname {
		min-width: 150px;
		font-weight: 500;
	}
	.witbl .sem {
		font-weight: 650;
		background: var(--surface-2);
		/* the inputs are fixed width, so without a floor the semester columns get squeezed to their text */
		min-width: 84px;
		padding-left: 10px;
		padding-right: 12px;
	}
	.witbl { min-width: 820px; }
	.witbl td.moved {
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.wifoot {
		display: flex;
		justify-content: flex-end;
		padding-top: 12px;
	}
	.wilist {
		display: none;
	}
	@media (max-width: 760px) {
		.witbl {
			display: none;
		}
		/* a bottom sheet on a phone, header and Reset stay put and the classes scroll between them */
		.wrap {
			padding: 0;
			place-items: end center;
		}
		.panel {
			width: 100%;
			/* shared phone height, the floating incognito button sits over every popup at 104-138px so stay below it */
			height: min(85dvh, calc(100dvh - 146px));
			padding: 16px 14px calc(14px + env(safe-area-inset-bottom));
			border-radius: var(--radius) var(--radius) 0 0;
			border-bottom: 0;
		}
		.sub {
			font-size: 0.78rem;
		}
		.close {
			width: 40px;
			height: 40px;
		}
		.wilist {
			display: flex;
			flex-direction: column;
			gap: 10px;
		}
		.wicard {
			display: flex;
			flex-direction: column;
			gap: 6px;
			padding: 10px 12px;
			background: var(--surface-2);
			border: 1px solid var(--border);
			border-radius: 12px;
		}
		.winame {
			margin: 0;
			font-size: 0.95rem;
			font-weight: 600;
		}
		.wihalf {
			display: flex;
			flex-direction: column;
			gap: 4px;
		}
		.wihl {
			font-size: 0.72rem;
			color: var(--text-3);
		}
		.wigrid {
			display: grid;
			grid-template-columns: repeat(4, minmax(0, 1fr));
			gap: 6px;
		}
		.wicell {
			display: flex;
			flex-direction: column;
			gap: 3px;
			min-width: 0;
		}
		.wicl {
			font-size: 0.68rem;
			color: var(--text-3);
		}
		/* the fixed 72px input is too wide for a quarter of the card, let it shrink to its cell */
		.wicell :global(.pi) {
			display: flex;
			width: 100%;
		}
		.wicell :global(.pi input) {
			width: 100%;
			min-width: 0;
			padding: 7px 6px;
			font-size: 1rem;
		}
		.wisem {
			font-size: 1rem;
			padding: 7px 0;
		}
		.wisem.moved {
			text-decoration: underline;
			text-underline-offset: 3px;
		}
	}
</style>
