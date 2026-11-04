<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	// overall what-if button + popup, type a percent per class and the semester grades follow
	import { tick } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { flip } from 'svelte/animate';
	import { scale, slide } from 'svelte/transition';
	import { countsInGpa, type SnapshotCourse } from '@skylight/core';
	import CountUp from '$lib/components/CountUp.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Incog from '$lib/components/Incog.svelte';
	import PctInput from '$lib/components/PctInput.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { gradeColor } from '$lib/color';
	import { courseGrade, extraCourse, fmtPct, inOrder, moveId, prettyCourse, type ExtraCourse, type ExtraLevel } from '$lib/derive';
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
	const real = $derived(
		(app.snapshot?.courses ?? []).filter((c) => countsInGpa(c, app.gpaCfg)).map((c) => ({ id: c.id, c, x: null as ExtraCourse | null }))
	);
	const rows = $derived(
		inOrder([...app.extra.map((x) => ({ id: x.id, c: extraCourse(x), x })), ...real], app.wiOrder).map(({ c, x }) => {
			const base = (id: string): number | null =>
				id.startsWith('SE') ? (c.grid[id]?.percent ?? null) : courseGrade(c, id, app.whatIf[c.id]);
			return { c, x, base, edited: !x && Object.keys(app.overall[c.id] ?? {}).length > 0 };
		})
	);
	const LEVELS: ReadonlyArray<{ id: ExtraLevel; label: string }> = [
		{ id: 'regular', label: 'Regular' },
		{ id: 'honors', label: 'Honors' },
		{ id: 'ap', label: 'AP' }
	];
	// the table and the phone cards both render, so focus the name field that's visible
	const ids = () => rows.map((r) => r.c.id);
	const visible = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)].find((e) => e.offsetParent);
	async function add() {
		const id = app.addExtra(ids());
		await tick();
		visible(`[data-xname="${id}"]`)?.focus();
		scroller?.scrollTo({ top: 0 });
	}

	let dragId = $state<string | null>(null);
	// on window, not pointer capture: the row moving in the dom releases the capture mid-drag
	function grab(e: PointerEvent, id: string) {
		if (e.button !== 0) return;
		e.preventDefault();
		dragId = id;
		const end = () => {
			drop();
			removeEventListener('pointermove', drag);
			removeEventListener('pointerup', end);
			removeEventListener('pointercancel', end);
		};
		addEventListener('pointermove', drag);
		addEventListener('pointerup', end);
		addEventListener('pointercancel', end);
	}
	function drag(e: PointerEvent) {
		if (!dragId) return;
		const over = [...document.querySelectorAll<HTMLElement>('[data-row]')].find((el) => {
			const b = el.getBoundingClientRect();
			return b.height > 0 && e.clientY >= b.top && e.clientY < b.bottom;
		})?.dataset.row;
		if (!over || over === dragId) return;
		app.reorderWi(moveId(ids(), dragId, ids().indexOf(over)));
	}
	const drop = () => (dragId = null);
	// keyed rows move in the dom, which can drop focus, so put it back on the handle
	async function nudge(e: KeyboardEvent, id: string) {
		const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
		if (!d) return;
		e.preventDefault();
		app.reorderWi(moveId(ids(), id, ids().indexOf(id) + d));
		await tick();
		visible(`[data-grip="${id}"]`)?.focus();
	}
	const semOf = (c: SnapshotCourse, id: 'S1' | 'S2') => courseGrade(c, id, app.whatIf[c.id], app.overall[c.id]);

	let expanded = $state<Record<string, boolean>>({});
	let scroller = $state<HTMLDivElement | null>(null);
	const cues = scrollCues(() => scroller);
	// a slide ending is neither a resize nor a mutation, so scrollCues wouldn't recheck
	const recue = () => scroller?.dispatchEvent(new Event('scroll'));
</script>

{#snippet grip(id: string, name: string)}
	<button
		class="grip"
		class:held={dragId === id}
		type="button"
		data-grip={id}
		data-nopull
		aria-label="Move {name}, use the up and down arrow keys"
		title="Drag to reorder"
		onpointerdown={(e) => grab(e, id)}
		onkeydown={(e) => nudge(e, id)}><Icon name="grip" size={16} /></button
	>
{/snippet}

{#snippet xhead(x: ExtraCourse)}
	<span class="xhead">
		<input class="xname" type="text" maxlength="60" placeholder="New course" aria-label="Course name" data-xname={x.id} value={x.label} oninput={(e) => app.editExtra(x.id, { label: e.currentTarget.value })} />
		<select class="xlvl" aria-label="Level" value={x.level} onchange={(e) => app.editExtra(x.id, { level: e.currentTarget.value as ExtraLevel })}>
			{#each LEVELS as l (l.id)}<option value={l.id}>{l.label}</option>{/each}
		</select>
		<button class="xrm" type="button" aria-label="Remove {x.label || 'new course'}" title="Remove" onclick={() => app.removeExtra(x.id)}><Icon name="x" size={13} /></button>
	</span>
{/snippet}

<svelte:window onkeydown={onKeydown} />

<button class="btn wibtn" type="button" onclick={show}>
	What-if{#if app.hasOverall()}<i class="wion" aria-hidden="true" transition:scale={{ start: 0.4, duration: ms(200) }}></i>{/if}
</button>

{#if open}
	<div use:portal>
		<Sheet bind:panel onclose={close} labelledby="wi-popup-title" fill width="1100px" maxh="min(85vh, 760px)" pad="18px 20px" phonePad="4px 14px calc(14px + env(safe-area-inset-bottom, 0px))">
			<div class="phead">
				<div>
					<h2 id="wi-popup-title">What-if</h2>
					<p class="faint small sub">
						Type a nine-weeks or exam grade and the semester grades and GPA update. Add course tries out a class you don't have. Nothing is saved.
					</p>
				</div>
				<button class="close" type="button" onclick={close} aria-label="Close"><Icon name="x" size={18} /></button>
			</div>
			<div class="wiscroll" class:fdt={cues.past} class:fdb={cues.more} bind:this={scroller}>
				<button class="btn wiaddtop" type="button" onclick={add}><Icon name="plus" size={15} />Add course</button>
				<div class="wilist">
					{#each rows as r (r.c.id)}
						{@const on = !!r.x || !!expanded[r.c.id]}
						<section class="wicard" class:held={dragId === r.c.id} data-row={r.c.id} aria-label={r.x ? 'New course' : prettyCourse(r.c.name)} animate:flip={{ duration: ms(180) }}>
							<div class="wirow">
							{@render grip(r.c.id, r.x ? r.x.label || 'new course' : prettyCourse(r.c.name))}
							{#if r.x}
								<div class="wixh">{@render xhead(r.x)}</div>
							{:else}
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
							{/if}
							</div>
							{#if on}
								<div class="wibody" id="wi-{r.c.id}" transition:slide={{ duration: r.x ? 0 : ms(220), easing: cubicOut }} onintroend={recue} onoutroend={recue}>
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
							<tr data-ig class:incog={app.incognito} class:xrow={r.x} class:held={dragId === r.c.id} data-row={r.c.id} animate:flip={{ duration: ms(180) }}>
								<td class="cname">
									{@render grip(r.c.id, r.x ? r.x.label || 'new course' : prettyCourse(r.c.name))}
									{#if r.x}{@render xhead(r.x)}{:else}{prettyCourse(r.c.name)}{/if}
								</td>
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
				<button class="btn" type="button" disabled={!app.hasOverall() && !app.wiOrder.length} onclick={() => app.resetOverall()}><Icon name="reset" size={15} />Reset</button>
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
	.witbl { min-width: 900px; margin-bottom: 12px; }
	.witbl th:first-child { padding-left: 32px; }
	.witbl td.cname { padding-left: 2px; }
	.wiaddtop {
		gap: 6px;
		margin-bottom: 10px;
		padding: 5px 12px;
		font-size: 0.85rem;
	}
	.grip {
		display: inline-grid;
		place-items: center;
		flex: none;
		width: 24px;
		height: 30px;
		margin-right: 6px;
		padding: 0;
		vertical-align: middle;
		background: none;
		border: 0;
		border-radius: 6px;
		color: var(--text-3);
		cursor: grab;
		/* the browser's own pan would take the drag otherwise */
		touch-action: none;
	}
	.grip:hover { color: var(--text); }
	.grip:focus-visible { outline: 2px solid var(--text-3); outline-offset: -2px; }
	.grip.held { cursor: grabbing; color: var(--text); }
	.witbl tr.held td,
	.wicard.held {
		background: var(--surface-2);
	}
	.xhead {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		vertical-align: middle;
	}
	.xname,
	.xlvl {
		height: 30px;
		padding: 0 8px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: 8px;
		color: var(--text);
		font: inherit;
		font-size: 0.85rem;
	}
	.xname { width: 80px; min-width: 0; }
	.xlvl { width: 78px; padding: 0 4px; }
	.xname:focus-visible,
	.xlvl:focus-visible {
		outline: 2px solid var(--text-3);
		outline-offset: 1px;
	}
	.xrm {
		display: grid;
		place-items: center;
		flex: none;
		width: 22px;
		height: 22px;
		padding: 0;
		background: none;
		border: 0;
		border-radius: 999px;
		color: var(--text-3);
		cursor: pointer;
	}
	.xrm:hover { color: var(--text); background: var(--surface-2); }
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
		.wiaddtop { justify-content: center; width: 100%; min-height: 44px; margin-bottom: 8px; font-size: 0.95rem; }
		.wirow { display: flex; align-items: center; padding-left: 4px; }
		.wirow .winame { flex: 1 1 auto; min-width: 0; }
		.wirow .wihd { padding-left: 2px; }
		.wirow .grip { width: 32px; height: 44px; margin-right: 0; }
		.wixh { flex: 1 1 auto; min-width: 0; padding: 10px 10px 10px 0; }
		.wixh .xhead { display: flex; }
		.wixh .xname { flex: 1 1 auto; width: auto; height: 40px; font-size: 16px; }
		.wixh .xlvl { width: auto; height: 40px; font-size: 16px; }
		.wixh .xrm { width: 32px; height: 32px; }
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
	@media (max-width: 760px) {
		:global(:root[data-motion='reduce']) .wiscroll,
		:global(:root[data-motion='reduce']) .wisum,
		:global(:root[data-motion='reduce']) .wichev {
			transition: none;
		}
	}
</style>
