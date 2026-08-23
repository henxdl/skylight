<script lang="ts">
	// nine-weeks/semester grades are what-if aware, exams and final come straight off skyward's grid instead
	import type { SnapshotCourse } from '@skylight/core';
	import { tick, untrack } from 'svelte';
	import { backOut, cubicOut } from 'svelte/easing';
	import { fade } from 'svelte/transition';
	import { openCourseSheet } from '$lib/components/ClassDetailSheet.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { gradeColor } from '$lib/color';
	import { courseGrade, coursePeriod, currentSemester, prettyCourse } from '$lib/derive';
	import { ms, reducedMotion } from '$lib/motion';
	import { app } from '$lib/state.svelte';

	type ColId = 'NW1' | 'NW2' | 'SE1' | 'S1' | 'NW3' | 'NW4' | 'SE2' | 'S2' | 'FIN';
	interface Col {
		id: ColId;
		label: string;
		sem: 1 | 2;
	}
	const S1_COLS: Col[] = [
		{ id: 'NW1', label: 'NW1', sem: 1 },
		{ id: 'NW2', label: 'NW2', sem: 1 },
		{ id: 'SE1', label: 'Exam', sem: 1 },
		{ id: 'S1', label: 'Sem 1', sem: 1 }
	];
	const S2_COLS: Col[] = [
		{ id: 'NW3', label: 'NW3', sem: 2 },
		{ id: 'NW4', label: 'NW4', sem: 2 },
		{ id: 'SE2', label: 'Exam', sem: 2 },
		{ id: 'S2', label: 'Sem 2', sem: 2 },
		{ id: 'FIN', label: 'Final', sem: 2 }
	];
	const FROM_GRID = new Set<ColId>(['SE1', 'SE2', 'FIN']);

	type View = 's1' | 's2' | 'both';
	let view = $state<View>(currentSemester(app.snapshot!) === 'S2' ? 's2' : 's1');
	const colsFor = (v: View) => (v === 's1' ? S1_COLS : v === 's2' ? S2_COLS : [...S1_COLS, ...S2_COLS]);
	// what the grid shows, on a sem 1 / sem 2 switch these trail `view` while old columns slide out
	let shown = $state<Col[]>(untrack(() => colsFor(view)));
	let tracks = $state(untrack(() => shown.length));

	const snap = $derived(app.snapshot!);

	function valueFor(course: SnapshotCourse, col: ColId): number | null {
		if (FROM_GRID.has(col)) return course.grid[col]?.percent ?? null;
		return courseGrade(course, col, app.whatIf[course.id]);
	}

	const rows = $derived(
		snap.courses
			.map((c) => ({ c, period: coursePeriod(snap, c) }))
			.sort(
				(a, b) =>
					(a.period ? Number(a.period.split('/')[0]) : 99) -
					(b.period ? Number(b.period.split('/')[0]) : 99)
			)
	);

	// fixed template, not a fluid 1fr name column, so "both" view's 9 columns scroll instead of squeezing the name away
	const rowTemplate = $derived(`38px minmax(150px,1fr) repeat(${tracks}, 58px)`);
	const rowMinWidth = $derived(38 + 150 + tracks * 74 + 40);

	// sem 1 columns enter and leave from the left, sem 2 from the right, so a column never changes sides
	const SLIDE = 28;
	type ColParams = { sem: 1 | 2; delay?: number; pop?: boolean };
	function colIn(node: Element, { sem, delay = 0, pop = false }: ColParams) {
		if (reducedMotion()) return fade(node, { duration: 160 });
		const dx = (sem === 2 ? 1 : -1) * SLIDE;
		return {
			delay,
			duration: ms(260),
			easing: pop ? backOut : cubicOut,
			css: (t: number, u: number) =>
				`opacity: ${Math.min(t, 1)}; transform: translateX(${u * dx}px) scale(${1 - (pop ? 0.14 : 0) * u})`
		};
	}
	function colOut(node: Element, { sem }: { sem: 1 | 2 }) {
		if (reducedMotion()) return fade(node, { duration: 120 });
		const dx = (sem === 2 ? 1 : -1) * SLIDE;
		return {
			duration: ms(170),
			easing: cubicOut,
			css: (t: number, u: number) => `opacity: ${t}; transform: translateX(${u * dx}px)`
		};
	}

	// active highlight is one element gliding between the buttons
	let seg = $state<HTMLElement | null>(null);
	let card = $state<HTMLElement | null>(null);
	let pill = $state({ x: 0, w: 0 });
	let pillReady = $state(false);
	function measurePill() {
		const on = seg?.querySelector<HTMLElement>('[aria-checked="true"]');
		if (on) pill = { x: on.offsetLeft, w: on.offsetWidth };
	}
	$effect(() => {
		void view;
		void seg;
		measurePill();
		if (seg && !pillReady) requestAnimationFrame(() => (pillReady = true));
	});

	function cells(): HTMLElement[] {
		return Array.from(card?.querySelectorAll<HTMLElement>('[data-cell]') ?? []);
	}
	// surviving cells keep their DOM node, record where they sit now and glide from there
	// removing columns holds the old grid width until they leave, or they'd wrap and push rows down
	let pendingOuts = 0;
	let pendingCols: Col[] | null = null;
	let releaseTimer: ReturnType<typeof setTimeout> | undefined;
	function release() {
		clearTimeout(releaseTimer);
		if (!pendingCols) return;
		// dropping tracks also shrinks the grid's overall width, which lets the name column's 1fr
		// claim the newly-freed space - the surviving cells don't move in the array, but they do
		// jump on screen the instant that happens, so flip them from where they actually were
		const before = reducedMotion() ? null : new Map(cells().map((el) => [el.dataset.cell!, el.getBoundingClientRect()]));
		shown = pendingCols;
		tracks = pendingCols.length;
		pendingCols = null;
		if (!before) return;
		void tick().then(() => {
			for (const el of cells()) {
				const prev = before.get(el.dataset.cell!);
				if (!prev) continue;
				const dx = prev.left - el.getBoundingClientRect().left;
				// a large leftward shift isn't the 1fr name column settling, it's a whole semester's
				// worth of columns having just vanished ahead of this one (both -> sem 2) - sliding the
				// survivors across that gap only reads as the sem 1 exit slide (also leftward) bleeding
				// onto sem 2's columns, so just let them land instead of compounding into a second
				// slide in the same direction - the mirror case (both -> sem 1) doesn't have that problem:
				// sem 2's columns exit to the right, and freed space pushes the sem 1 survivors right
				// too, but nothing else is already sliding right to compound with, so letting that one
				// glide normally is what reads as "gently" moving over instead of snapping into place
				if (Math.abs(dx) < 0.5 || dx < -80) continue;
				el.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], {
					duration: 340,
					easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)'
				});
			}
		});
	}
	function outroEnded() {
		if (pendingCols && --pendingOuts <= 0) release();
	}
	function setView(next: View) {
		if (next === view) return;
		release();
		const target = colsFor(next);
		const removing = shown.filter((c) => !target.some((t) => t.id === c.id));
		if (removing.length && !reducedMotion()) {
			view = next;
			// staying columns keep their place, removed ones slide out first
			pendingOuts = cells().filter((el) => removing.some((c) => c.id === el.dataset.col)).length;
			pendingCols = target;
			shown = shown.filter((c) => target.some((t) => t.id === c.id));
			releaseTimer = setTimeout(release, ms(600));
			if (pendingOuts === 0) release();
			return;
		}
		const before = reducedMotion()
			? null
			: new Map(cells().map((el) => [el.dataset.cell!, el.getBoundingClientRect()]));
		view = next;
		shown = target;
		tracks = target.length;
		if (!before) return;
		void tick().then(() => {
			const live = new Set<string>(shown.map((c) => c.id));
			for (const el of cells()) {
				const prev = before.get(el.dataset.cell!);
				if (!prev || !live.has(el.dataset.col as ColId)) continue;
				const dx = prev.left - el.getBoundingClientRect().left;
				if (Math.abs(dx) < 0.5) continue;
				el.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], {
					duration: ms(340),
					easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)'
				});
			}
		});
	}

	// arrow keys move between rows, so the table works without a mouse
	function onKey(e: KeyboardEvent) {
		if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
		const rowEls = [...document.querySelectorAll<HTMLElement>('.trow')];
		const nxt =
			rowEls[
				rowEls.indexOf(document.activeElement as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1)
			];
		if (!nxt) return;
		e.preventDefault();
		nxt.focus();
	}

	function openRow(e: MouseEvent, id: string) {
		if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
			return;
		e.preventDefault();
		openCourseSheet(id);
	}
</script>

<svelte:head><title>Grades · Skylight</title></svelte:head>
<svelte:window onresize={measurePill} />

<header>
	<div>
		<h1>Grades</h1>
		<p class="muted sub">Every class, nine weeks by nine weeks.</p>
	</div>
	<div class="seg" role="radiogroup" aria-label="Which semester's columns to show" bind:this={seg}>
		<span
			class="glide"
			class:ready={pillReady}
			aria-hidden="true"
			style:width="{pill.w}px"
			style:transform="translateX({pill.x}px)"
		></span>
		{#each [['s1', 'Sem 1'], ['s2', 'Sem 2'], ['both', 'Both']] as const as [v, label] (v)}
			<button class="btn" role="radio" aria-checked={view === v} onclick={() => setView(v)}
				>{label}</button
			>
		{/each}
	</div>
</header>

<div class="card" bind:this={card}>
	<div
		class="thead"
		style:grid-template-columns={rowTemplate}
		style:min-width="{rowMinWidth}px"
		style:--cols={tracks}
	>
		<span></span><span>Class</span>
		<!-- keyed on col.id so only columns appearing animate, not the rows below -->
		{#each shown as col, ci (col.id)}
			<span
				class="r"
				data-cell="h|{col.id}"
				data-col={col.id}
				in:colIn={{ sem: col.sem, delay: Math.min(ci * 24, 180) }}
				onoutroend={outroEnded} out:colOut={{ sem: col.sem }}>{col.label}</span
			>
		{/each}
	</div>
	<div class="cascade" role="presentation" onkeydown={onKey}>
		{#each rows as r, ri (r.c.id)}
			<a
				class="trow"
				href="/app/courses/{r.c.id}"
				data-sheet-link
				onclick={(e) => openRow(e, r.c.id)}
				style:grid-template-columns={rowTemplate}
				style:min-width="{rowMinWidth}px"
				style:--cols={tracks}
			>
				<span class="per" title="Class period">{r.period ?? '·'}</span>
				<span class="name">
					{prettyCourse(r.c.name)}
					{#if app.hasWhatIf(r.c.id)}<em class="tag">what-if</em>{/if}
					{#if r.c.missingAssignments}<em class="tag miss">{r.c.missingAssignments} missing</em
						>{/if}
				</span>
				<div class="vals">
					{#each shown as col, ci (col.id)}
						{@const v = valueFor(r.c, col.id)}
						<span
							class="chip"
							class:empty={v == null}
							style:color={gradeColor(v)}
							aria-label={v == null ? 'No grade' : undefined}
							in:colIn={{ sem: col.sem, delay: Math.min(ri * 7 + ci * 24, 180), pop: true }}
							onoutroend={outroEnded} out:colOut={{ sem: col.sem }}
							data-label={col.label}
							data-cell="{r.c.id}|{col.id}"
							data-col={col.id}
							>{#if v == null}<i class="dash" aria-hidden="true"></i>{:else}{Math.round(
									v
								)}{/if}</span
						>
					{/each}
				</div>
			</a>
		{/each}
		{#if rows.length === 0}<p class="muted empty">No classes yet.</p>{/if}
	</div>
</div>

<style>
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		flex-wrap: wrap;
		margin-bottom: 16px;
	}
	h1 {
		margin: 0;
	}
	.sub {
		margin: 2px 0 0;
	}
	.seg {
		position: relative;
		display: flex;
		gap: 6px;
	}
	.seg .btn {
		position: relative;
		padding: 7px 14px;
		transition:
			color 0.3s ease,
			background-color 0.3s ease,
			border-color 0.3s ease;
	}
	.seg .btn[aria-checked='true'] {
		background: transparent;
		border-color: transparent;
		color: var(--accent-text);
	}
	.glide {
		position: absolute;
		left: 0;
		top: 0;
		bottom: 0;
		border-radius: 10px;
		background: var(--accent);
		box-shadow: 0 6px 18px color-mix(in srgb, var(--accent) 28%, transparent);
		pointer-events: none;
	}
	.glide.ready {
		transition:
			transform 0.38s cubic-bezier(0.3, 1.25, 0.5, 1),
			width 0.38s cubic-bezier(0.3, 1.25, 0.5, 1);
	}

	.card {
		overflow-x: auto;
	}
	/* gap between rows, not a border - a border read as a stray line through the row above once rows got taller */
	.cascade {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.vals {
		display: contents;
	}
	.thead,
	.trow {
		display: grid;
		gap: 16px;
		align-items: center;
	}
	.thead {
		font-size: 0.8rem;
		color: var(--text-3);
		padding: 0 10px 12px;
		white-space: nowrap;
	}
	.trow {
		position: relative;
		padding: 18px 10px 18px 16px;
		border-radius: 10px;
		transition:
			background-color 0.2s ease,
			transform 0.2s ease,
			box-shadow 0.2s ease;
	}
	.trow::before {
		content: '';
		position: absolute;
		left: 2px;
		top: 10px;
		bottom: 10px;
		width: 3px;
		border-radius: 3px;
		background: var(--accent);
		opacity: 0;
		transform: scaleY(0.35);
		transform-origin: center;
		transition:
			opacity 0.2s ease,
			transform 0.25s cubic-bezier(0.3, 1.4, 0.5, 1);
	}
	.trow:hover {
		background: var(--surface-2);
		transform: translateX(4px);
		box-shadow: var(--shadow);
	}
	.trow:hover::before {
		opacity: 1;
		transform: scaleY(1);
	}
	.trow:focus-visible {
		outline: 2px solid var(--text-3);
		outline-offset: -2px;
	}
	.trow:focus-visible::before {
		opacity: 1;
		transform: scaleY(1);
	}
	/* pin every cell to the first grid row so none auto-places into a new one */
	.trow > * {
		grid-row: 1;
	}
	.per {
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		border-radius: 9px;
		background: var(--surface-2);
		color: var(--text-2);
		font-size: 0.9rem;
		font-weight: 650;
		font-variant-numeric: tabular-nums;
	}
	.name {
		min-width: 0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		font-size: 1.05rem;
		font-weight: 600;
	}
	.tag {
		font-style: normal;
		font-size: 0.7rem;
		margin-left: 8px;
		padding: 2px 7px;
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--text-2);
		border: 1px solid var(--border);
	}
	.tag.miss {
		color: var(--bad);
	}
	.r {
		text-align: right;
	}

	.chip {
		display: grid;
		place-items: center;
		height: 40px;
		font-size: 1.15rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.chip.empty {
		opacity: 0.5;
	}
	/* drawn bar, not the "–" glyph, which sat low enough in its line box to read as an underscore */
	.dash {
		display: block;
		width: 12px;
		height: 3px;
		border-radius: 2px;
		background: currentColor;
	}

	.empty {
		padding: 24px 8px;
		text-align: center;
	}

	@media (max-width: 700px) {
		header {
			flex-wrap: wrap;
		}
		.seg {
			width: 100%;
		}
		.seg .btn {
			flex: 1;
		}
		/* phones: each class becomes a card, badge and name on top, its values in a four-wide grid underneath */
		.thead {
			display: none;
		}
		.cascade {
			display: flex;
			flex-direction: column;
			gap: 10px;
		}
		.trow {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			column-gap: 10px;
			row-gap: 10px;
			padding: 12px;
			border: 1px solid var(--border);
			border-radius: 14px;
			min-width: 0 !important;
			grid-template-columns: none !important;
		}
		.trow .per {
			width: 28px;
			height: 28px;
			flex: none;
		}
		.trow .name {
			flex: 1;
			min-width: 0;
			font-size: 0.95rem;
			white-space: normal;
		}
		.trow .vals {
			display: grid;
			grid-template-columns: repeat(4, minmax(0, 1fr));
			gap: 10px 8px;
			width: 100%;
		}
		.trow .chip {
			display: flex;
			flex-direction: column;
			align-items: flex-start;
			text-align: left;
			font-size: 1rem;
		}
		.trow .chip::before {
			content: attr(data-label);
			font-size: 0.7rem;
			color: var(--text-3);
			font-weight: 500;
			margin-bottom: 2px;
		}
	}
</style>
