<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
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
	import InfoTip from '$lib/components/InfoTip.svelte';
	import PctInput from '$lib/components/PctInput.svelte';
	import Select from '$lib/components/Select.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { gradeColor } from '$lib/color';
	import { courseGrade, extraCourse, fmtPct, inOrder, moveId, prettyCourse, type ExtraCourse, type ExtraLevel } from '$lib/derive';
	import { ms } from '$lib/motion';
	import { scrollCues } from '$lib/scrollCues.svelte';
	import { app } from '$lib/state.svelte';

	let { open = $bindable(false) }: { open?: boolean } = $props();

	let panel = $state<HTMLDivElement | null>(null);
	let opener: HTMLElement | null = null;
	let confirming = $state(false);
	let said = $state('');
	function show(e: MouseEvent) {
		opener = e.currentTarget as HTMLElement;
		open = true;
		void tick().then(() => panel?.focus());
	}
	function close() {
		open = false;
		confirming = false;
		opener?.focus();
		opener = null;
	}
	function resetAll() {
		confirming = false;
		app.resetOverall();
		said = 'Every what-if grade and added course is cleared.';
	}
	function edit(c: SnapshotCourse, id: string, p: number | null) {
		app.setOverall(c.id, id, p);
		const name = prettyCourse(c.name) || 'New course';
		said = `${name}: Sem 1 ${fmtPct(semOf(c, 'S1'))}, Sem 2 ${fmtPct(semOf(c, 'S2'))}`;
	}
	// a sticky or transformed header would trap the fixed popup in its stacking context, so move it to body
	function portal(node: HTMLElement) {
		document.body.appendChild(node);
		return { destroy: () => node.remove() };
	}

	const WI_COLS = ['NW1', 'NW2', 'SE1', 'S1', 'NW3', 'NW4', 'SE2', 'S2'] as const;
	// phones get a dropdown per class with its two semesters, the 9-column table doesn't fit
	const HALVES = [
		{ label: 'Sem 1', sem: 'S1', ids: ['NW1', 'NW2', 'SE1'] },
		{ label: 'Sem 2', sem: 'S2', ids: ['NW3', 'NW4', 'SE2'] }
	] as const;
	const colLabel = (id: string): string => (id.startsWith('SE') ? 'Exam' : id);
	const colName = (id: string): string => (id === 'SE1' ? 'Sem 1 exam' : id === 'SE2' ? 'Sem 2 exam' : id);
	const isSem = (id: string): boolean => id === 'S1' || id === 'S2';
	const LEVEL_TAG: Readonly<Record<string, string>> = { honors: 'Honors', ap: 'AP' };
	function tagOf(r: { c: SnapshotCourse; x: ExtraCourse | null }): string | null {
		const tag = r.x ? null : (LEVEL_TAG[app.gpaCfg.classify(r.c.name)] ?? null);
		return tag && !new RegExp(`\\b${tag}\\b`, 'i').test(r.c.name) ? tag : null;
	}
	const chg = (cid: string, id: string): boolean => app.overall[cid]?.[id] != null;
	const moved = (v: number | null, was: number | null): boolean => v != null && was != null && Math.abs(v - was) >= 0.005;
	function resetRow(cid: string) {
		for (const k of Object.keys(app.overall[cid] ?? {})) app.setOverall(cid, k, null);
	}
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

	const LEVEL_OPTS = LEVELS.map((l) => ({ value: l.id, label: l.label }));

	interface Drag {
		id: string;
		pid: number;
		order: string[];
		from: number;
		to: number;
		dy: number;
		shift: number;
		mids: number[];
		y0: number;
		s0: number;
		phase: 'drag' | 'drop' | 'home';
	}
	const SPRING = 'cubic-bezier(0.34, 1.56, 0.64, 1)';
	const SETTLE_MS = 260;
	const EDGE = 48;
	let dg = $state<Drag | null>(null);
	const dragId = $derived(dg?.phase === 'drag' ? dg.id : null);
	let settling = $state(false);
	let lastY = 0;
	let raf = 0;

	function grab(e: PointerEvent, id: string) {
		if (e.button !== 0 || dg || !scroller) return;
		const els = [...scroller.querySelectorAll<HTMLElement>('[data-row]')].filter((el) => el.getClientRects().length);
		const order = els.map((el) => el.dataset.row ?? '');
		const from = order.indexOf(id);
		if (from < 0) return;
		e.preventDefault();
		const bs = els.map((el) => el.getBoundingClientRect());
		const b = bs[from]!;
		const nb = bs[from + 1] ?? bs[from - 1];
		const gap = !nb ? 0 : nb.top > b.top ? nb.top - b.bottom : b.top - nb.bottom;
		lastY = e.clientY;
		dg = { id, pid: e.pointerId, order, from, to: from, dy: 0, shift: b.height + gap, mids: bs.map((r) => (r.top + r.bottom) / 2), y0: e.clientY, s0: scroller.scrollTop, phase: 'drag' };
		addEventListener('pointermove', onMove);
		addEventListener('pointerup', onUp);
		addEventListener('pointercancel', onCancel);
		addEventListener('keydown', onEsc, true);
		raf = requestAnimationFrame(edge);
	}
	$effect(() => unlisten);
	function unlisten() {
		removeEventListener('pointermove', onMove);
		removeEventListener('pointerup', onUp);
		removeEventListener('pointercancel', onCancel);
		removeEventListener('keydown', onEsc, true);
		cancelAnimationFrame(raf);
	}
	function onMove(e: PointerEvent) {
		if (e.pointerId !== dg?.pid) return;
		lastY = e.clientY;
		follow();
	}
	function onUp(e: PointerEvent) {
		if (e.pointerId === dg?.pid) void release(true);
	}
	function onCancel(e: PointerEvent) {
		if (e.pointerId === dg?.pid) void release(false);
	}
	function onEsc(e: KeyboardEvent) {
		if (e.key !== 'Escape') return;
		e.preventDefault();
		e.stopImmediatePropagation();
		void release(false);
	}
	function follow() {
		if (dg?.phase !== 'drag') return;
		const d = dg;
		d.dy = lastY - d.y0 + (scroller?.scrollTop ?? d.s0) - d.s0;
		const c = d.mids[d.from]! + d.dy;
		d.to = d.mids.filter((m, i) => i !== d.from && m < c).length;
	}
	function edge() {
		if (dg?.phase !== 'drag' || !scroller) return;
		const b = scroller.getBoundingClientRect();
		const v = lastY < b.top + EDGE ? lastY - b.top - EDGE : lastY > b.bottom - EDGE ? lastY - b.bottom + EDGE : 0;
		if (v) {
			scroller.scrollTop += Math.max(-14, Math.min(14, v / 3));
			follow();
		}
		raf = requestAnimationFrame(edge);
	}
	async function release(commit: boolean) {
		const d = dg;
		if (d?.phase !== 'drag') return;
		unlisten();
		if (commit && d.to !== d.from) {
			const el = visible(`[data-row="${d.id}"]`);
			const r0 = el?.getBoundingClientRect();
			d.phase = 'drop';
			settling = true;
			app.reorderWi(moveId(d.order, d.id, d.to));
			await tick();
			const r1 = el?.getBoundingClientRect();
			if (r0 && r1) d.dy += (r0.top + r0.bottom) / 2 - (r1.top + r1.bottom) / 2;
			await tick();
			// flush styles so the transition starts at the pointer, not the old slot
			el?.getBoundingClientRect();
			settling = false;
		}
		d.phase = 'home';
		setTimeout(() => {
			if (dg === d) dg = null;
		}, ms(SETTLE_MS + 40));
	}
	function tf(id: string): string | null {
		const d = dg;
		if (!d) return null;
		if (id === d.id) return d.phase === 'home' ? null : `translateY(${d.dy}px) scale(1.02)`;
		if (d.phase !== 'drag') return null;
		const i = d.order.indexOf(id);
		const s = i < d.from && i >= d.to ? d.shift : i > d.from && i <= d.to ? -d.shift : 0;
		return s ? `translateY(${s}px)` : null;
	}
	function tx(id: string): string | null {
		const d = dg;
		if (!d) return null;
		const t = `${ms(SETTLE_MS)}ms ${SPRING}`;
		if (id === d.id) return d.phase === 'home' ? `transform ${t}, box-shadow ${ms(200)}ms ease` : 'none';
		return d.phase === 'drop' ? 'none' : `transform ${t}`;
	}
	// keyed rows move in the dom, which can drop focus, so put it back on the handle
	async function nudge(e: KeyboardEvent, id: string) {
		const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
		if (!d) return;
		e.preventDefault();
		app.reorderWi(moveId(ids(), id, ids().indexOf(id) + d));
		await tick();
		visible(`[data-grip="${id}"]`)?.focus();
	}
	const focusNow = (node: HTMLElement) => node.focus();
	const semOf = (c: SnapshotCourse, id: 'S1' | 'S2') => courseGrade(c, id, app.whatIf[c.id], app.overall[c.id]);

	let expanded = $state<Record<string, boolean>>({});
	function toggleRow(id: string, on: boolean) {
		if (!on && matchMedia('(max-width: 1160px)').matches) expanded = {};
		expanded[id] = !on;
	}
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

{#snippet xcard(x: ExtraCourse)}
	<div class="wixh">
		<label class="wixf">
			<span class="wicl">Course</span>
			<input class="xname" type="text" maxlength="60" placeholder="New course" data-xname={x.id} value={x.label} oninput={(e) => app.editExtra(x.id, { label: e.currentTarget.value })} />
		</label>
		<div class="wixf wixl">
			<span class="wicl" aria-hidden="true">Level</span>
			<Select value={x.level} options={LEVEL_OPTS} label="Level" onchange={(v) => app.editExtra(x.id, { level: v as ExtraLevel })} />
		</div>
		<button class="xrm" type="button" aria-label="Remove {x.label || 'new course'}" title="Remove" onclick={() => app.removeExtra(x.id)}><Icon name="x" size={15} /></button>
	</div>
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

<button class="btn wibtn" type="button" onclick={show}>
	What-if{#if app.hasOverall()}<i class="wion" aria-hidden="true" transition:scale={{ start: 0.4, duration: ms(200) }}></i>{/if}
</button>

{#if open}
	<div use:portal>
		<Sheet bind:panel onclose={close} labelledby="wi-popup-title" fill width="1100px" maxh="min(85vh, 760px)" pad="18px 20px" phonePad="4px 14px calc(14px + env(safe-area-inset-bottom, 0px))">
			<div class="phead">
				<div class="ttl">
					<h2 id="wi-popup-title">What-if</h2>
					<InfoTip label="About what-if">
						<p>Type a nine-weeks or exam grade and the semester grades{app.hideGpa ? '' : ' and GPA'} update. Add course tries out a class you don't have.</p>
						<p>{app.persistWhatIf ? 'Saved to your account until you reset it.' : 'Not saved, it clears when you leave or your grades refresh.'}</p>
					</InfoTip>
				</div>
				<button class="close" type="button" onclick={close} aria-label="Close"><Icon name="x" size={18} /></button>
			</div>
			<div class="wiscroll" class:fdt={cues.past} class:fdb={cues.more} bind:this={scroller}>
				<button class="btn wiaddtop" type="button" onclick={add}><Icon name="plus" size={15} />Add course</button>
				<div class="wilist">
					{#each rows as r (r.c.id)}
						{@const on = !!r.x || !!expanded[r.c.id]}
						{@const tag = tagOf(r)}
						<section class="wicard" class:held={dragId === r.c.id} class:lift={dg?.id === r.c.id} style:transform={tf(r.c.id)} style:transition={tx(r.c.id)} data-row={r.c.id} aria-label={r.x ? 'New course' : prettyCourse(r.c.name)} animate:flip={{ duration: settling ? 0 : ms(180) }}>
							<div class="wirow">
								{@render grip(r.c.id, r.x ? r.x.label || 'new course' : prettyCourse(r.c.name))}
								{#if r.x}
									{@render xcard(r.x)}
								{:else}
									<h3 class="winame">
										<button class="wihd" type="button" aria-expanded={on} aria-controls="wi-{r.c.id}" onclick={() => toggleRow(r.c.id, on)}>
											<span class="wint">
												{prettyCourse(r.c.name)}{#if tag}<span class="lvl">{tag}</span>{/if}{#if r.edited}<i class="widot" aria-hidden="true"></i><span class="vh">, what-if</span>{/if}
											</span>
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
										{@const was = courseGrade(r.c, half.sem)}
										{@const mv = moved(v, was)}
										<div class="wihalf">
											<div class="wihl" data-ig class:incog={app.incognito}>
												<span>{half.label}</span>
												<span class="wires">
													{#if mv}<span class="was num">was <Incog seed="{r.c.id}|{half.sem}|was" has={was != null}>{fmtPct(was)}</Incog></span>{/if}
													<strong class="num wisem" style:color={gradeColor(v)}><Incog seed="{r.c.id}|{half.sem}" has={v != null}><CountUp value={v} suffix="%" /></Incog></strong>
												</span>
											</div>
											<div class="wigrid">
												{#each half.ids as id (id)}
													{@const val = app.overall[r.c.id]?.[id] ?? r.base(id)}
													<div class="wicell" class:chg={chg(r.c.id, id)} data-ig class:incog={app.incognito}>
														<span class="wicl">{colLabel(id)}</span>
														<Incog seed="{r.c.id}|{id}" has={val != null} boxed>
															<PctInput
																label="{r.x ? r.x.label || 'New course' : prettyCourse(r.c.name)} {colName(id)} percent"
																value={val}
																onchange={(p) => edit(r.c, id, p)}
															/>
														</Incog>
													</div>
												{/each}
											</div>
										</div>
									{/each}
									{#if r.edited}
										<button class="btn wirst" type="button" aria-label="Reset {prettyCourse(r.c.name)}" onclick={() => resetRow(r.c.id)}><Icon name="reset" size={14} />Reset class</button>
									{/if}
								</div>
							{/if}
						</section>
					{/each}
				</div>
				<table class="witbl">
					<thead>
						<tr>
							<th class="cname">Class</th>
							{#each WI_COLS as id (id)}<th class="r" class:sem={isSem(id)} class:fh={id === 'NW3'}>{colLabel(id)}</th>{/each}
							<th class="rst"><span class="vh">Reset</span></th>
						</tr>
					</thead>
					<tbody>
						{#each rows as r (r.c.id)}
							{@const tag = tagOf(r)}
							<tr data-ig class:incog={app.incognito} class:xrow={r.x} class:held={dragId === r.c.id} class:lift={dg?.id === r.c.id} style:transform={tf(r.c.id)} style:transition={tx(r.c.id)} data-row={r.c.id} animate:flip={{ duration: settling ? 0 : ms(180) }}>
								<td class="cname">
									<span class="cn">
										{@render grip(r.c.id, r.x ? r.x.label || 'new course' : prettyCourse(r.c.name))}
										{#if r.x}{@render xhead(r.x)}{:else}<span class="cnt" title={prettyCourse(r.c.name)}>{prettyCourse(r.c.name)}</span>{#if tag}<span class="lvl">{tag}</span>{/if}{/if}
									</span>
								</td>
								{#each WI_COLS as id (id)}
									{#if id === 'S1' || id === 'S2'}
										{@const v = courseGrade(r.c, id, app.whatIf[r.c.id], app.overall[r.c.id])}
										{@const was = courseGrade(r.c, id)}
										<td class="r num sem">
											<span class="semv">
												<strong style:color={gradeColor(v)}><Incog seed="{r.c.id}|{id}" has={v != null}><CountUp value={v} suffix="%" /></Incog></strong>
												{#if moved(v, was)}<span class="was">was <Incog seed="{r.c.id}|{id}|was" has={was != null}>{fmtPct(was)}</Incog></span>{/if}
											</span>
										</td>
									{:else}
										{@const val = app.overall[r.c.id]?.[id] ?? r.base(id)}
										<td class="r in" class:chg={chg(r.c.id, id)} class:fh={id === 'NW3'}>
											<Incog seed="{r.c.id}|{id}" has={val != null} boxed>
												<PctInput
													label="{r.x ? r.x.label || 'New course' : prettyCourse(r.c.name)} {colName(id)} percent"
													value={val}
													onchange={(v) => edit(r.c, id, v)}
												/>
											</Incog>
										</td>
									{/if}
								{/each}
								<td class="rst">
									{#if r.edited}<button class="rowrst" type="button" aria-label="Reset {prettyCourse(r.c.name)}" title="Reset this class" onclick={() => resetRow(r.c.id)}><Icon name="reset" size={14} /></button>{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<p class="vh" aria-live="polite">{said}</p>
			<div class="wifoot">
				{#if confirming}
					<div class="wiconfirm" role="group" aria-label="Reset what-if">
						<span class="small muted">Clear every what-if grade and added course?</span>
						<button class="btn" type="button" use:focusNow onclick={() => (confirming = false)}>Cancel</button>
						<button class="btn wigo" type="button" onclick={resetAll}>Reset</button>
					</div>
				{:else}
					<button class="btn" type="button" disabled={!app.hasOverall() && !app.wiOrder.length} onclick={() => (confirming = true)}><Icon name="reset" size={15} />Reset</button>
				{/if}
			</div>
		</Sheet>
	</div>
{/if}

<style>
	.wibtn {
		margin-left: 8px;
		padding: 5px 12px;
		font-size: var(--fs-sm);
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
	.ttl { display: flex; align-items: center; gap: 10px; }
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
		font-size: var(--fs-base);
	}
	.witbl th {
		position: sticky;
		top: 0;
		background: var(--surface);
		color: var(--text-3);
		font-size: var(--fs-sm);
		font-weight: 500;
		text-align: left;
		padding: 0 8px 10px;
		box-shadow: inset 0 -1px 0 var(--border);
		z-index: 3;
	}
	.witbl th.fh { box-shadow: inset 1px 0 0 var(--border), inset 0 -1px 0 var(--border); }
	.witbl th.r,
	.witbl td.r {
		text-align: right;
	}
	.witbl td {
		height: 48px;
		padding: 6px 8px;
		border-top: 1px solid var(--border);
		white-space: nowrap;
	}
	.witbl tbody tr:first-child td { border-top: 0; }
	.witbl .cname {
		min-width: 150px;
		font-weight: 500;
	}
	.witbl .fh { border-left: 1px solid var(--border); }
	.cn { display: flex; align-items: center; gap: 6px; min-width: 0; }
	.cn .grip { margin-right: 0; }
	.cnt { max-width: 260px; overflow: hidden; text-overflow: ellipsis; }
	.lvl {
		display: inline-block;
		flex: none;
		margin-left: 6px;
		color: var(--text-3);
		font-size: var(--fs-sm);
		font-weight: 500;
		vertical-align: 1px;
	}
	.cn .lvl { margin-left: 0; }
	.wisem,
	.semv strong {
		transition: color 0.4s ease;
	}
	.witbl .sem {
		font-weight: 650;
		/* the inputs are fixed width, so without a floor the semester columns get squeezed to their text */
		min-width: 92px;
		padding-left: 12px;
		padding-right: 14px;
	}
	.semv { display: inline-flex; flex-direction: column; align-items: flex-end; line-height: 1.2; }
	.was { color: var(--text-3); font-size: var(--fs-sm); font-weight: 400; }
	.witbl td.in { position: relative; padding-left: 14px; }
	.witbl td.chg::before {
		content: '';
		position: absolute;
		top: 50%;
		left: 4px;
		width: 5px;
		height: 5px;
		margin-top: -2.5px;
		border-radius: 999px;
		background: var(--accent);
	}
	.chg :global(.pi input) { border-color: var(--text-3); }
	.witbl .rst { width: 40px; padding: 0 4px; text-align: center; }
	.rowrst {
		display: inline-grid;
		place-items: center;
		width: 28px;
		height: 28px;
		padding: 0;
		background: none;
		border: 0;
		border-radius: 999px;
		color: var(--text-3);
		cursor: pointer;
		transition: color 0.2s ease, background-color 0.2s ease;
	}
	.rowrst:hover { color: var(--text); background: var(--surface-2); }
	.rowrst:focus-visible { outline: 2px solid var(--text-3); outline-offset: 1px; }
	.widot {
		display: inline-block;
		width: 6px;
		height: 6px;
		margin-left: 6px;
		border-radius: 999px;
		background: var(--accent);
		vertical-align: 2px;
	}
	.vh {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	.witbl { margin-bottom: 12px; }
	.witbl :global(.pi input) { padding: 6px; }
	.witbl :global(.bx) { width: 66px; padding: 0 4px; }
	.witbl th:first-child { padding-left: 32px; }
	.witbl td.cname { padding-left: 2px; }
	.wiaddtop {
		gap: 6px;
		margin-bottom: 10px;
		padding: 5px 12px;
		font-size: var(--fs-sm);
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
		border-radius: var(--radius-sm);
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
	.lift { position: relative; z-index: 2; }
	.witbl tr.held,
	.wicard.held {
		box-shadow: var(--shadow-popup);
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
		border-radius: var(--radius-sm);
		color: var(--text);
		font: inherit;
		font-size: var(--fs-sm);
	}
	.xname { width: 128px; min-width: 0; }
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
	.wifoot {
		display: flex;
		justify-content: flex-end;
		padding-top: 12px;
	}
	.wiconfirm { display: flex; align-items: center; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
	.wiconfirm .small { font-size: var(--fs-sm); }
	.wigo { color: var(--bad); border-color: color-mix(in srgb, var(--bad) 45%, var(--border)); }
	.wilist {
		display: none;
	}
	@media (max-width: 760px) {
		.wibtn::after {
			content: '';
			position: absolute;
			inset: -7px 0;
		}
		.close {
			display: none;
		}
	}
	/* the table needs about 1070px, narrower than that it stacks instead of scrolling sideways */
	@media (max-width: 1160px) {
		.witbl {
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
		}
		.wiaddtop { justify-content: center; width: 100%; min-height: 44px; margin-bottom: 6px; font-size: var(--fs-base); }
		.wirow { display: flex; align-items: center; padding-left: 4px; }
		.wirow .winame { flex: 1 1 auto; min-width: 0; }
		.wirow .wihd { padding-left: 2px; }
		.wirow .grip { width: 32px; height: 44px; margin-right: 0; }
		.wixh {
			flex: 1 1 auto;
			display: grid;
			grid-template-columns: minmax(0, 1fr) 104px 32px;
			align-items: end;
			gap: 8px;
			min-width: 0;
			padding: 10px 8px 10px 2px;
			font-size: var(--fs-md);
		}
		.wixf { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
		.wixf .xname {
			width: 100%;
			height: 44px;
			padding: 0 10px;
			font-size: var(--fs-md);
		}
		.wixl :global(.dd) {
			min-height: 44px;
			padding: 0 10px;
			background: var(--surface-2);
			border-radius: var(--radius-sm);
			font-size: var(--fs-md);
		}
		.wixh .xrm { width: 32px; height: 44px; border-radius: var(--radius-sm); }
		.wicard { border-top: 1px solid var(--border); }
		.wicard:first-child { border-top-color: transparent; }
		.wicard.lift { border-top-color: transparent; border-radius: var(--radius-md); }
		.winame {
			margin: 0;
			font-size: var(--fs-base);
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
			border-radius: var(--radius-md);
			background: none;
			text-align: left;
			cursor: pointer;
		}
		.wihd:focus-visible {
			outline: 2px solid var(--text-3);
			outline-offset: -2px;
		}
		.wint { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
		.wisum {
			flex: none;
			display: flex;
			gap: 10px;
			font-size: var(--fs-sm);
			transition: opacity 0.2s ease, visibility 0.2s ease;
		}
		.wihd[aria-expanded='true'] .wisum {
			opacity: 0;
			visibility: hidden;
		}
		.wisv { display: flex; flex-direction: column; align-items: flex-end; min-width: 44px; }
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
			gap: 14px;
			padding: 2px 4px 16px 36px;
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
			font-size: var(--fs-sm);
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
			font-size: var(--fs-md);
		}
		.wicl {
			font-size: var(--fs-sm);
			color: var(--text-3);
		}
		.wires { display: flex; align-items: baseline; gap: 8px; }
		.wires .was { font-size: var(--fs-sm); }
		.wicell.chg .wicl::after {
			content: '';
			display: inline-block;
			width: 5px;
			height: 5px;
			margin-left: 5px;
			border-radius: 999px;
			background: var(--accent);
			vertical-align: 1px;
		}
		.wirst { align-self: flex-end; gap: 6px; min-height: 40px; padding: 6px 12px; font-size: var(--fs-sm); }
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
		.wisem { font-size: var(--fs-md); }
	}
	@media (max-width: 1160px) {
		:global(:root[data-motion='reduce']) .wiscroll,
		:global(:root[data-motion='reduce']) .wisum,
		:global(:root[data-motion='reduce']) .wichev {
			transition: none;
		}
	}
</style>
