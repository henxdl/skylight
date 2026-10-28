<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	// overall what-if button + popup, type a percent per class and the semester grades follow
	import { tick } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { scale, slide } from 'svelte/transition';
	import { countsInGpa, type SnapshotCourse } from '@skylight/core';
	import CountUp from '$lib/components/CountUp.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Incog from '$lib/components/Incog.svelte';
	import PctInput from '$lib/components/PctInput.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { gradeColor } from '$lib/color';
	import { courseGrade, fmtPct, prettyCourse } from '$lib/derive';
	import { ms } from '$lib/motion';
	import { scrollCues } from '$lib/scrollCues.svelte';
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
	// phones get a dropdown per class with its two semesters, the 9-column table doesn't fit
	const HALVES = [
		{ label: 'Fall', sem: 'S1', ids: ['NW1', 'NW2', 'SE1'] },
		{ label: 'Spring', sem: 'S2', ids: ['NW3', 'NW4', 'SE2'] }
	] as const;
	const colLabel = (id: string): string => (id.startsWith('SE') ? 'Exam' : id);
	const rows = $derived(
		(app.snapshot?.courses ?? []).filter((c) => countsInGpa(c, app.gpaCfg)).map((c) => {
			const base = (id: string): number | null =>
				id.startsWith('SE') ? (c.grid[id]?.percent ?? null) : courseGrade(c, id, app.whatIf[c.id]);
			return { c, base, edited: Object.keys(app.overall[c.id] ?? {}).length > 0 };
		})
	);
	const semOf = (c: SnapshotCourse, id: 'S1' | 'S2') => courseGrade(c, id, app.whatIf[c.id], app.overall[c.id]);

	let expanded = $state<Record<string, boolean>>({});
	let scroller = $state<HTMLDivElement | null>(null);
	const cues = scrollCues(() => scroller);
	// a slide ending is neither a resize nor a mutation, so scrollCues wouldn't recheck
	const recue = () => scroller?.dispatchEvent(new Event('scroll'));
</script>

<svelte:window onkeydown={onKeydown} />

<button class="btn wibtn" type="button" onclick={show}>
	What-if{#if app.hasOverall()}<i class="wion" aria-hidden="true" transition:scale={{ start: 0.4, duration: ms(200) }}></i>{/if}
</button>

{#if open}
	<div use:portal>
		<Sheet bind:panel onclose={close} labelledby="wi-popup-title" fill width="1040px" maxh="min(85vh, 760px)" pad="18px 20px" phonePad="4px 14px calc(14px + env(safe-area-inset-bottom, 0px))">
			<div class="phead">
				<div>
					<h2 id="wi-popup-title">What-if</h2>
					<p class="faint small sub">
						Type a nine-weeks or exam grade and the semester grades and GPA update. Nothing is saved.
					</p>
				</div>
				<button class="close" type="button" onclick={close} aria-label="Close"><Icon name="x" size={18} /></button>
			</div>
			<div class="wiscroll" class:fdt={cues.past} class:fdb={cues.more} bind:this={scroller}>
				<div class="wilist">
					{#each rows as r (r.c.id)}
						{@const on = !!expanded[r.c.id]}
						<section class="wicard" aria-label={prettyCourse(r.c.name)}>
							<h3 class="winame">
								<button class="wihd" type="button" aria-expanded={on} aria-controls="wi-{r.c.id}" onclick={() => (expanded[r.c.id] = !on)}>
									<span class="wint">{prettyCourse(r.c.name)}{#if r.edited}<em class="witag">what-if</em>{/if}</span>
									<span class="wisum">
										{#each HALVES as half (half.sem)}
											{@const v = semOf(r.c, half.sem)}
											<span class="wisv" data-ig class:incog={app.incognito}>
												<span class="wicl">{half.label}</span>
												<strong class="num" style:color={gradeColor(v)}><Incog seed="{r.c.id}|{half.sem}" has={v != null}>{fmtPct(v)}</Incog></strong>
											</span>
										{/each}
									</span>
									<span class="wichev" class:on><Icon name="back" size={15} /></span>
								</button>
							</h3>
							{#if on}
								<div class="wibody" id="wi-{r.c.id}" transition:slide={{ duration: ms(220), easing: cubicOut }} onintroend={recue} onoutroend={recue}>
									{#each HALVES as half (half.sem)}
										{@const v = semOf(r.c, half.sem)}
										{@const was = courseGrade(r.c, half.sem, app.whatIf[r.c.id])}
										<div class="wihalf">
											<div class="wihl">
												<span>{half.label}</span>
												<span data-ig class:incog={app.incognito}>
													<strong class="num wisem" class:moved={v != null && was != null && Math.abs(v - was) >= 0.005} style:color={gradeColor(v)}><Incog seed="{r.c.id}|{half.sem}" has={v != null}><CountUp value={v} suffix="%" /></Incog></strong>
												</span>
											</div>
											<div class="wigrid">
												{#each half.ids as id (id)}
													{@const val = app.overall[r.c.id]?.[id] ?? r.base(id)}
													<div class="wicell" data-ig class:incog={app.incognito}>
														<span class="wicl">{colLabel(id)}</span>
														<Incog seed="{r.c.id}|{id}" has={val != null} boxed>
															<PctInput
																label="{prettyCourse(r.c.name)} {id}"
																value={val}
																onchange={(p) => app.setOverall(r.c.id, id, p)}
															/>
														</Incog>
													</div>
												{/each}
											</div>
										</div>
									{/each}
								</div>
							{/if}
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
							<tr data-ig class:incog={app.incognito}>
								<td class="cname">{prettyCourse(r.c.name)}</td>
								{#each WI_COLS as id (id)}
									{#if id === 'S1' || id === 'S2'}
										{@const v = courseGrade(r.c, id, app.whatIf[r.c.id], app.overall[r.c.id])}
										{@const was = courseGrade(r.c, id, app.whatIf[r.c.id])}
										<td class="r num sem" class:moved={v != null && was != null && Math.abs(v - was) >= 0.005} style:color={gradeColor(v)}><Incog seed="{r.c.id}|{id}" has={v != null}><CountUp value={v} suffix="%" /></Incog></td>
									{:else}
										{@const val = app.overall[r.c.id]?.[id] ?? r.base(id)}
										<td class="r">
											<Incog seed="{r.c.id}|{id}" has={val != null} boxed>
												<PctInput
													label="{prettyCourse(r.c.name)} {id}"
													value={val}
													onchange={(v) => app.setOverall(r.c.id, id, v)}
												/>
											</Incog>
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
		</Sheet>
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
		flex: 0 1 auto;
		min-height: 0;
		overflow: auto;
		overscroll-behavior: contain;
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
	.wisem,
	.witbl td.sem {
		transition: color 0.4s ease;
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
		.wibtn::after {
			content: '';
			position: absolute;
			inset: -7px 0;
		}
		.witbl {
			display: none;
		}
		.sub {
			font-size: 0.78rem;
		}
		.close {
			display: none;
		}
		.wiscroll {
			flex: 1 1 auto;
			min-height: 120px;
			overflow-x: hidden;
			-webkit-mask-image: linear-gradient(to bottom, transparent, #000 var(--fd-t), #000 calc(100% - var(--fd-b)), transparent);
			mask-image: linear-gradient(to bottom, transparent, #000 var(--fd-t), #000 calc(100% - var(--fd-b)), transparent);
			transition: --fd-t 0.2s ease, --fd-b 0.2s ease;
		}
		.wiscroll.fdt { --fd-t: 28px; }
		.wiscroll.fdb { --fd-b: 36px; }
		.wilist {
			display: flex;
			flex-direction: column;
			gap: 8px;
		}
		.wicard {
			background: var(--surface-2);
			border: 1px solid var(--border);
			border-radius: 12px;
		}
		.winame {
			margin: 0;
			font-size: 0.95rem;
			font-weight: 600;
		}
		.wihd {
			display: flex;
			align-items: center;
			gap: 10px;
			width: 100%;
			min-height: 56px;
			padding: 8px 10px 8px 12px;
			border: 0;
			border-radius: 12px;
			background: none;
			text-align: left;
			cursor: pointer;
		}
		.wihd:focus-visible {
			outline: 2px solid var(--text-3);
			outline-offset: -2px;
		}
		.wint { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
		.witag {
			display: inline-block;
			margin-left: 6px;
			padding: 1px 6px;
			border: 1px solid var(--border);
			border-radius: 999px;
			background: var(--surface);
			color: var(--text-2);
			font-size: 0.68rem;
			font-style: normal;
			font-weight: 500;
		}
		.wisum {
			flex: none;
			display: flex;
			gap: 10px;
			font-size: 0.8rem;
			transition: opacity 0.2s ease, visibility 0.2s ease;
		}
		.wihd[aria-expanded='true'] .wisum {
			opacity: 0;
			visibility: hidden;
		}
		.wisv { display: flex; flex-direction: column; align-items: flex-end; }
		.wichev {
			flex: none;
			display: flex;
			color: var(--text-3);
			transform: rotate(-90deg);
			transition: transform 0.2s ease;
		}
		.wichev.on { transform: rotate(90deg); }
		.wibody {
			display: flex;
			flex-direction: column;
			gap: 12px;
			padding: 0 12px 12px;
		}
		.wihalf {
			display: flex;
			flex-direction: column;
			gap: 6px;
		}
		.wihl {
			display: flex;
			align-items: baseline;
			justify-content: space-between;
			gap: 8px;
			font-size: 0.8rem;
			color: var(--text-2);
		}
		.wigrid {
			display: grid;
			grid-template-columns: repeat(3, minmax(0, 1fr));
			gap: 8px;
		}
		.wicell {
			display: flex;
			flex-direction: column;
			gap: 3px;
			min-width: 0;
			font-size: 16px;
		}
		.wicl {
			font-size: 0.68rem;
			color: var(--text-3);
		}
		/* 72px is too wide for a third of a small phone, the decoy box shrinks with it */
		.wicell :global(.ig),
		.wicell :global(.pi) {
			display: flex;
			width: 100%;
		}
		.wicell :global(.rv) { flex: 1 1 auto; min-width: 0; }
		.wicell :global(.bx) { flex: 1 1 auto; width: auto; min-width: 0; padding: 0 6px; }
		.wicell :global(.pi input) {
			flex: 1 1 auto;
			width: 100%;
			min-width: 0;
			min-height: 44px;
			padding: 0 6px;
			scroll-margin-block: 44px;
		}
		.wisem { font-size: 1rem; }
		.wisem.moved {
			text-decoration: underline;
			text-underline-offset: 3px;
		}
	}
	@media (max-width: 760px) and (prefers-reduced-motion: reduce) {
		.wiscroll,
		.wisum,
		.wichev {
			transition: none;
		}
	}
</style>
