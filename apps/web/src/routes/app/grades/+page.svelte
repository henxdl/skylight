<script lang="ts">
	// nine-weeks/semester grades are what-if aware, exams and final come straight off skyward's grid instead
	import type { SnapshotCourse } from '@skylight/core';
	import { page } from '$app/state';
	import { fade } from 'svelte/transition';
	import { openCourseSheet } from '$lib/components/ClassDetailSheet.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { gradeColor } from '$lib/color';
	import { courseGrade, coursePeriod, currentSemester, prettyCourse } from '$lib/derive';
	import { courseKey, ms, receiveCourse, sendCourse } from '$lib/motion';
	import { app } from '$lib/state.svelte';

	type ColId = 'NW1' | 'NW2' | 'SE1' | 'S1' | 'NW3' | 'NW4' | 'SE2' | 'S2' | 'FIN';
	interface Col {
		id: ColId;
		label: string;
	}
	const S1_COLS: Col[] = [
		{ id: 'NW1', label: 'NW1' },
		{ id: 'NW2', label: 'NW2' },
		{ id: 'SE1', label: 'Exam' },
		{ id: 'S1', label: 'Sem 1' }
	];
	const S2_COLS: Col[] = [
		{ id: 'NW3', label: 'NW3' },
		{ id: 'NW4', label: 'NW4' },
		{ id: 'SE2', label: 'Exam' },
		{ id: 'S2', label: 'Sem 2' },
		{ id: 'FIN', label: 'Final' }
	];
	const FROM_GRID = new Set<ColId>(['SE1', 'SE2', 'FIN']);

	type View = 's1' | 's2' | 'both';
	let view = $state<View>(currentSemester(app.snapshot!) === 'S2' ? 's2' : 's1');
	const columns = $derived(view === 's1' ? S1_COLS : view === 's2' ? S2_COLS : [...S1_COLS, ...S2_COLS]);

	const snap = $derived(app.snapshot!);
	const openId = $derived(page.state?.courseId ?? null);

	function valueFor(course: SnapshotCourse, col: ColId): number | null {
		if (FROM_GRID.has(col)) return course.grid[col]?.percent ?? null;
		return courseGrade(course, col, app.whatIf[course.id]);
	}

	const rows = $derived(
		snap.courses
			.map((c) => ({ c, period: coursePeriod(snap, c) }))
			.sort((a, b) => (a.period ? Number(a.period.split('/')[0]) : 99) - (b.period ? Number(b.period.split('/')[0]) : 99))
	);

	// fixed template, not a fluid 1fr name column, so "both" view's 9 columns scroll instead of squeezing the name away
	const rowTemplate = $derived(`38px minmax(150px,1fr) repeat(${columns.length}, 58px)`);
	const rowMinWidth = $derived(38 + 150 + columns.length * 74 + 40);

	// arrow keys move between rows, so the table works without a mouse
	function onKey(e: KeyboardEvent) {
		if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
		const rowEls = [...document.querySelectorAll<HTMLElement>('.trow')];
		const nxt = rowEls[rowEls.indexOf(document.activeElement as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1)];
		if (!nxt) return;
		e.preventDefault();
		nxt.focus();
	}

	function openRow(e: MouseEvent, id: string) {
		if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
		e.preventDefault();
		openCourseSheet(id);
	}
</script>

<svelte:head><title>Grades · Skylight</title></svelte:head>

<header>
	<div>
		<h1>Grades</h1>
		<p class="muted sub">Every class, nine weeks by nine weeks.</p>
	</div>
	<div class="seg" role="radiogroup" aria-label="Which semester's columns to show">
		{#each [['s1', 'Sem 1'], ['s2', 'Sem 2'], ['both', 'Both']] as const as [v, label] (v)}
			<button class="btn" class:primary={view === v} role="radio" aria-checked={view === v} onclick={() => (view = v)}>{label}</button>
		{/each}
	</div>
</header>

<div class="card">
	<div class="thead" style:grid-template-columns={rowTemplate} style:min-width="{rowMinWidth}px" style:--cols={columns.length}>
		<span></span><span>Class</span>
		<!-- keyed on col.id so only columns appearing animate, not the rows below -->
		{#each columns as col (col.id)}
			<span class="r" in:fade={{ duration: ms(200) }}>{col.label}</span>
		{/each}
	</div>
	<div class="cascade" role="presentation" onkeydown={onKey}>
		{#each rows as r (r.c.id)}
			<a
				class="trow"
				href="/app/courses/{r.c.id}"
				onclick={(e) => openRow(e, r.c.id)}
				style:grid-template-columns={rowTemplate}
				style:min-width="{rowMinWidth}px"
				style:--cols={columns.length}
			>
				<span class="per" title="Class period">{r.period ?? '·'}</span>
				{#if openId !== r.c.id}
					<span class="name" in:receiveCourse={{ key: courseKey('name', r.c.id) }} out:sendCourse={{ key: courseKey('name', r.c.id) }}>
						{prettyCourse(r.c.name)}
						{#if app.hasWhatIf(r.c.id)}<em class="tag">what-if</em>{/if}
						{#if r.c.missingAssignments}<em class="tag miss">{r.c.missingAssignments} missing</em>{/if}
					</span>
				{:else}
					<span class="name" aria-hidden="true"></span>
				{/if}
				<div class="vals">
					{#each columns as col (col.id)}
						{@const v = valueFor(r.c, col.id)}
						<span
							class="chip"
							class:empty={v == null}
							style:color={gradeColor(v)}
							aria-label={v == null ? 'No grade' : undefined}
							in:fade={{ duration: ms(200) }}
							data-label={col.label}
						>{#if v == null}<i class="dash" aria-hidden="true"></i>{:else}{Math.round(v)}{/if}</span>
					{/each}
				</div>
			</a>
		{/each}
		{#if rows.length === 0}<p class="muted empty">No classes yet.</p>{/if}
	</div>
</div>

<style>
	header { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 16px; }
	h1 { margin: 0; }
	.sub { margin: 2px 0 0; }
	.seg { display: flex; gap: 6px; }
	.seg .btn { padding: 7px 14px; }

	.card { overflow-x: auto; }
	/* gap between rows, not a border - a border read as a stray line through the row above once rows got taller */
	.cascade { display: flex; flex-direction: column; gap: 6px; }
	.vals { display: contents; }
	.thead, .trow {
		display: grid; gap: 16px; align-items: center;
	}
	.thead { font-size: 0.8rem; color: var(--text-3); padding: 0 10px 12px; white-space: nowrap; }
	.trow {
		position: relative; padding: 18px 10px 18px 16px; border-radius: 10px;
		transition: background-color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease;
	}
	.trow::before {
		content: ''; position: absolute; left: 2px; top: 10px; bottom: 10px; width: 3px; border-radius: 3px;
		background: var(--accent); opacity: 0; transform: scaleY(0.35); transform-origin: center;
		transition: opacity 0.2s ease, transform 0.25s cubic-bezier(0.3, 1.4, 0.5, 1);
	}
	.trow:hover { background: var(--surface-2); transform: translateX(4px); box-shadow: 0 8px 20px rgb(0 0 0 / 0.14); }
	.trow:hover::before { opacity: 1; transform: scaleY(1); }
	.trow:focus-visible { outline: 2px solid var(--text-3); outline-offset: -2px; }
	.trow:focus-visible::before { opacity: 1; transform: scaleY(1); }
	/* without grid-row: 1, the departing name's ghost placeholder auto-wraps to a new row and the row jumps height */
	.trow > * { grid-row: 1; }
	.per { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 9px; background: var(--surface-2); color: var(--text-2); font-size: 0.9rem; font-weight: 650; font-variant-numeric: tabular-nums; }
	.name { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 1.05rem; font-weight: 600; }
	.tag { font-style: normal; font-size: 0.7rem; margin-left: 8px; padding: 2px 7px; border-radius: 999px; background: var(--surface-2); color: var(--text-2); border: 1px solid var(--border); }
	.tag.miss { color: var(--bad); }
	.r { text-align: right; }

	.chip {
		display: grid; place-items: center; height: 40px;
		font-size: 1.15rem; font-weight: 700; font-variant-numeric: tabular-nums;
	}
	.chip.empty { opacity: 0.5; }
	/* drawn bar, not the "–" glyph, which sat low enough in its line box to read as an underscore */
	.dash { display: block; width: 12px; height: 3px; border-radius: 2px; background: currentColor; }

	.empty { padding: 24px 8px; text-align: center; }

	@media (max-width: 700px) {
		header { flex-wrap: wrap; }
		.seg { width: 100%; }
		.seg .btn { flex: 1; }
		/* phones: each class becomes a card, badge and name on top, its values in a four-wide grid underneath */
		.thead { display: none; }
		.cascade { display: flex; flex-direction: column; gap: 10px; }
		.trow { display: flex; flex-wrap: wrap; align-items: center; column-gap: 10px; row-gap: 10px; padding: 12px; border: 1px solid var(--border); border-radius: 14px; min-width: 0 !important; grid-template-columns: none !important; }
		.trow .per { width: 28px; height: 28px; flex: none; }
		.trow .name { flex: 1; min-width: 0; font-size: 0.95rem; white-space: normal; }
		.trow .vals { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px 8px; width: 100%; }
		.trow .chip { display: flex; flex-direction: column; align-items: flex-start; text-align: left; font-size: 1rem; }
		.trow .chip::before { content: attr(data-label); font-size: 0.7rem; color: var(--text-3); font-weight: 500; margin-bottom: 2px; }
	}
</style>
