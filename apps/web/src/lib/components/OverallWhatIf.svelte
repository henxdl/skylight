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
	const rows = $derived(
		(app.snapshot?.courses ?? []).filter((c) => countsInGpa(c)).map((c) => {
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
		width: min(1000px, 100%);
		max-height: min(85vh, 760px);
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
	}
	.witbl td.moved {
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.wifoot {
		display: flex;
		justify-content: flex-end;
		padding-top: 12px;
	}
</style>
