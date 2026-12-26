<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	// every column is what-if aware, gridGrade decides when exams and the final stay skyward's own
	import type { SnapshotCourse } from '@skylight/core';
	import { tick, untrack } from 'svelte';
	import { backOut, cubicOut } from 'svelte/easing';
	import { fade } from 'svelte/transition';
	import { openCourseSheet } from '$lib/components/ClassDetailSheet.svelte';
	import ExamWhatIfPopup from '$lib/components/ExamWhatIfPopup.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { trackFeature } from '$lib/analytics';
	import { gradeColor, letter } from '$lib/color';
	import { decoyPct } from '$lib/decoy';
	import { GRADE_DP, coursePeriod, currentSemester, emptyDualCredit, fmtNum, gridGrade, ovEdited, overrideNote, overrideOf, prettyCourse, visibleCourses, wiEdited } from '$lib/derive';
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
	const BOTH_COLS: Col[] = [
		{ id: 'S1', label: 'Sem 1', sem: 1 },
		{ id: 'S2', label: 'Sem 2', sem: 2 },
		{ id: 'FIN', label: 'Year', sem: 2 }
	];

	type View = 's1' | 's2' | 'both';
	const VIEWS: ReadonlyArray<readonly [View, string]> = [
		['s1', 'Sem 1'],
		['s2', 'Sem 2'],
		['both', 'Both']
	];
	const sem0: View = currentSemester(app.snapshot!) === 'S2' ? 's2' : 's1';
	let view = $state<View>(sem0);
	let pview = $state<View>(app.phoneGrade === 'year' ? 'both' : sem0);
	let confirmReset = $state(false);
	const anyWi = $derived(app.hasAnyWhatIf());
	const focusNow = (node: HTMLElement) => node.focus();
	function resetAll() {
		confirmReset = false;
		trackFeature('wi-reset-all');
		app.resetAllWhatIf();
	}

	const snap = $derived(app.snapshot!);
	const emptyDc = $derived(new Set(emptyDualCredit(snap, app.added).map((c) => c.id)));
	function addFor(e: MouseEvent, c: SnapshotCourse) {
		e.preventDefault();
		e.stopPropagation();
		app.openAddClass({ label: prettyCourse(c.name), level: 'ap' });
	}

	// all-dash exam column is filtered out, so it slides in once a grade exists
	const examGraded = $derived({
		1: snap.courses.some((c) => c.grid.SE1?.percent != null),
		2: snap.courses.some((c) => c.grid.SE2?.percent != null)
	});
	const graded = (cs: Col[]) =>
		cs.filter((c) => (c.id === 'SE1' ? examGraded[1] : c.id === 'SE2' ? examGraded[2] : true));
	const colsFor = (v: View) => graded(v === 'both' ? [...S1_COLS, ...S2_COLS] : v === 's1' ? S1_COLS : S2_COLS);

	// phones: both shows the averages, a semester shows its nine weeks, exam and average
	const phoneColsFor = (v: View) =>
		v === 'both' ? BOTH_COLS : graded(v === 's1' ? S1_COLS : S2_COLS.filter((c) => c.id !== 'FIN'));

	let phone = $state(typeof matchMedia !== 'undefined' && matchMedia('(max-width: 760px)').matches);
	const colsNow = () => (phone ? phoneColsFor(pview) : colsFor(view));
	// what the grid shows, on a switch these trail the selection while old columns slide out
	let shown = $state<Col[]>(untrack(colsNow));
	let tracks = $state(untrack(() => shown.length));

	const valueFor = (course: SnapshotCourse, col: ColId): number | null =>
		gridGrade(course, col, app.whatIf[course.id], app.overall[course.id]);
	const isWhatIf = (id: string): boolean => wiEdited(app.whatIf[id]) || ovEdited(app.overall[id]);
	const adjOf = (course: SnapshotCourse, col: ColId) => overrideOf(course, col, app.whatIf[course.id], app.overall[course.id]);
	const fmtV = (v: number): string => fmtNum(v, GRADE_DP);
	function rowLabel(c: SnapshotCourse, period: string | null): string {
		const vals = shown.map((col) => {
			const v = valueFor(c, col.id);
			return `${col.label} ${v == null ? 'no grade' : fmtV(v)}${adjOf(c, col.id) ? ' adjusted by teacher' : ''}`;
		});
		const miss = c.missingAssignments ? `${c.missingAssignments} missing` : '';
		return [prettyCourse(c.name), period ? `period ${period}` : '', isWhatIf(c.id) ? 'what-if' : '', miss, ...vals].filter(Boolean).join(', ');
	}

	const rows = $derived(
		visibleCourses(snap)
			.map((c) => ({ c, period: coursePeriod(snap, c) }))
			.sort(
				(a, b) =>
					(a.period ? Number(a.period.split('/')[0]) : 99) -
					(b.period ? Number(b.period.split('/')[0]) : 99)
			)
	);

	// fixed template, not a fluid 1fr name column, so a wide semester scrolls, not squeezes
	// root font size / 16, the app grows rem on big screens so the px columns and row height grow with the text
	let fs = $state(1);
	$effect(() => {
		const sync = () => (fs = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1);
		sync();
		addEventListener('resize', sync);
		return () => removeEventListener('resize', sync);
	});
	const rowTemplate = $derived(`${38 * fs}px minmax(${150 * fs}px,1fr) repeat(${tracks}, ${58 * fs}px)`);
	// real width of the grid: tracks and their 24px gaps plus the row's side padding
	const gridW = (n: number): number => (38 + 150 + n * 58) * fs + (n + 1) * 24 + 26;
	const rowMinWidth = $derived(gridW(tracks));

	// row padding fills whatever room .scroll has, so a few courses stretch and many squeeze toward PAD_MIN
	// CONTENT_H is the tallest cell at rest (.chip), a constant because measuring a row fed its own padding back in
	let scrollEl = $state<HTMLDivElement | null>(null);
	let theadEl = $state<HTMLDivElement | null>(null);
	let avail = $state(0);
	let headH = $state(34);
	let narrow = $state(false);
	// phone row content height varies, the sum of it is measured instead of assumed
	let rowsH = $state(0);
	// too many courses for the padding floor, rows drop to one line so they still fit
	let tight = $state(false);
	$effect(() => {
		const mq = matchMedia('(max-width: 760px)');
		const sync = () => (phone = mq.matches);
		sync();
		mq.addEventListener('change', sync);
		return () => mq.removeEventListener('change', sync);
	});
	let prevPhone = untrack(() => phone);
	$effect(() => {
		if (phone === prevPhone) return;
		prevPhone = phone;
		untrack(() => applyCols(colsNow()));
	});
	let remeasure = () => {};
	const PAD_MIN = 2;
	const CONTENT_H = $derived(30 * fs);
	const WIDE_W = $derived(gridW(S1_COLS.length + S2_COLS.length)); // with every column showing
	const BAR_H = 15; // classic horizontal scrollbar, overlay ones just leave a little slack
	$effect(() => {
		const el = scrollEl;
		const th = theadEl;
		if (!el || !th) return;
		// offsetHeight, not clientHeight: a horizontal bar eats clientHeight, rows got shorter
		// the thead is measured live too
		const read = () => {
			avail = el.offsetHeight;
			headH = th.offsetHeight;
			// whether the widest view needs a horizontal bar, same in every view so rows keep a height
			// offsetWidth, a vertical scrollbar appearing in one view must not flip this
			narrow = el.offsetWidth < WIDE_W;
			// phone only, sums each row's own height minus the padding it currently has
			// fractional heights, rounded ones left a few px of gap at the bottom
			rowsH = [...el.querySelectorAll<HTMLElement>('.trow')].reduce(
				(a, r) =>
					a + r.getBoundingClientRect().height - 2 * (parseFloat(getComputedStyle(r).paddingTop) || 0),
				0
			);
		};
		// measured loose first, tight only if that can't fit, both before the next paint so it never flashes
		const measure = async () => {
			tight = false;
			await tick();
			read();
			if (!phone) return;
			const n = Math.max(rows.length, 1);
			if (avail - 1 - headH - rowsH < n * 2 * PAD_MIN) {
				tight = true;
				await tick();
				read();
			}
		};
		const ro = new ResizeObserver(measure);
		ro.observe(el);
		ro.observe(th);
		void measure();
		remeasure = () => void measure();
		// fonts arriving late rewrap the names
		void document.fonts?.ready.then(() => remeasure());
		return () => ro.disconnect();
	});
	// the row list changing (a course appearing, names rewrapping) doesn't resize .scroll, so ask again
	$effect(() => {
		void rows.length;
		void tick().then(() => remeasure());
	});
	// phones: rows are free on the page background, padding splits whatever height is left after the header and the measured content, no cap so a few courses fill the screen
	const phonePad = $derived.by(() => {
		const n = Math.max(rows.length, 1);
		// rowsH already holds the 1px hairlines (border-top), 1px so rounding can't tip into a scrollbar
		const left = avail - 1 - headH - rowsH;
		// 1/64px is layout's own unit, coarser steps left px of gap over many rows
		return Math.max(tight ? 0 : PAD_MIN, Math.floor((left / n / 2) * 64) / 64);
	});
	const rowPad = $derived.by(() => {
		const n = Math.max(rows.length, 1);
		const gap = (n - 1) * 5; // .cascade's row gap
		// 4px margin and whole-pixel row heights so rounding can't push the total past the card
		const perRow = (avail - 4 - (narrow ? BAR_H : 0) - headH - gap) / n;
		return Math.max(PAD_MIN, Math.floor(perRow - CONTENT_H) / 2);
	});

	// incognito flip: rows stagger their blur and decoy crossfade for a moment, hover reveals stay instant
	let swapping = $state(false);
	let swapTimer: ReturnType<typeof setTimeout> | undefined;
	let prevIncog = untrack(() => app.incognito);
	$effect(() => {
		const on = app.incognito;
		if (on === prevIncog) return;
		prevIncog = on;
		swapping = true;
		clearTimeout(swapTimer);
		swapTimer = setTimeout(() => (swapping = false), ms(900));
	});

	// one highlight shared by the course rows, offsetTop/offsetHeight place it regardless of transforms or scroll
	let cascadeEl = $state<HTMLDivElement | null>(null);
	let hiEl = $state<HTMLDivElement | null>(null);
	// n bumps when the highlight appears, replays the bar's opening
	let hi = $state({ top: 0, height: 0, on: false, snap: false, end: false, n: 0 });
	let hiRow: HTMLElement | null = null;
	let ptr: { x: number; y: number } | null = null;
	const rowOf = (t: EventTarget | null): HTMLElement | null => {
		const row = t instanceof Element ? t.closest<HTMLElement>('.trow') : null;
		return row && cascadeEl?.contains(row) ? row : null;
	};
	function placeHighlight(row: HTMLElement) {
		const appear = !hi.on;
		if (appear) hi.n++;
		hiRow = row;
		hi.top = row.offsetTop;
		hi.height = row.offsetHeight;
		hi.end = row === [...(cascadeEl?.querySelectorAll('.trow') ?? [])].at(-1);
		if (!appear) return;
		// coming in from hidden it lands with no glide
		hi.snap = true;
		hi.on = true;
		void tick().then(() => {
			void hiEl?.offsetWidth;
			hi.snap = false;
		});
	}
	function hideHighlight() {
		hiRow = null;
		hi.on = false;
	}
	function onHover(e: PointerEvent) {
		if (e.pointerType === 'touch') return;
		ptr = { x: e.clientX, y: e.clientY };
		// the gap between rows has no row under it, keep the current one
		const row = rowOf(e.target);
		if (row) placeHighlight(row);
	}
	function onLeave() {
		ptr = null;
		hideHighlight();
	}
	function onFocusIn(e: FocusEvent) {
		const row = rowOf(e.target);
		if (row) placeHighlight(row);
	}
	function onFocusOut(e: FocusEvent) {
		if (cascadeEl?.contains(e.relatedTarget as Node | null) || cascadeEl?.matches(':hover')) return;
		hideHighlight();
	}
	// rows moved or resized, or the list scrolled under a still pointer
	function retarget() {
		const under = ptr ? rowOf(document.elementFromPoint(ptr.x, ptr.y)) : null;
		const row = under ?? (hiRow?.isConnected ? hiRow : null);
		if (row) placeHighlight(row);
		else if (hiRow) hideHighlight();
	}
	$effect(() => {
		const el = cascadeEl;
		const sc = scrollEl;
		if (!el || !sc) return;
		void rows;
		const ro = new ResizeObserver(() => untrack(retarget));
		ro.observe(el);
		for (const row of el.querySelectorAll('.trow')) ro.observe(row);
		const onScroll = () => untrack(retarget);
		sc.addEventListener('scroll', onScroll, { passive: true });
		untrack(retarget);
		return () => {
			ro.disconnect();
			sc.removeEventListener('scroll', onScroll);
		};
	});

	// sem 1 columns enter and leave from the left, sem 2 from the right, so a column never changes sides
	const SLIDE = 28;
	type ColParams = { sem: 1 | 2; delay?: number; pop?: boolean };
	function colIn(node: Element, { sem, delay = 0, pop = false }: ColParams) {
		if (reducedMotion()) return fade(node, { duration: ms(160) });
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
		if (reducedMotion()) return fade(node, { duration: ms(120) });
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
		void pview;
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
	let pendingBefore: Map<string, DOMRect> | null = null;
	let releaseTimer: ReturnType<typeof setTimeout> | undefined;
	function release() {
		clearTimeout(releaseTimer);
		if (!pendingCols) return;
		// flip survivors since the 1fr name column grows
		// from where they sat before the outro, they shift left once leavers go
		const before = reducedMotion()
			? null
			: (pendingBefore ?? new Map(cells().map((el) => [el.dataset.cell!, el.getBoundingClientRect()])));
		shown = pendingCols;
		tracks = pendingCols.length;
		pendingCols = null;
		pendingBefore = null;
		if (!before) return;
		void tick().then(() => {
			for (const el of cells()) {
				const prev = before.get(el.dataset.cell!);
				if (!prev) continue;
				const dx = prev.left - el.getBoundingClientRect().left;
				if (Math.abs(dx) < 0.5) continue;
				el.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], {
					duration: ms(340),
					easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)'
				});
			}
		});
	}
	function outroEnded() {
		if (pendingCols && --pendingOuts <= 0) release();
	}
	// columns slide through a width that briefly needs a horizontal bar, hold it off until they've landed
	let switching = $state(false);
	let switchTimer: ReturnType<typeof setTimeout> | undefined;
	function setView(next: View) {
		if (phone) {
			if (next === pview) return;
			pview = next;
		} else {
			if (next === view) return;
			view = next;
		}
		applyCols(colsNow());
	}

	// short names stay crisp, only one that actually overflows gets the fade
	function fadeLong(node: HTMLElement) {
		const check = () => node.classList.toggle('long', node.scrollWidth > node.clientWidth + 1);
		const ro = new ResizeObserver(check);
		ro.observe(node);
		void document.fonts?.ready.then(check);
		return { destroy: () => ro.disconnect() };
	}
	function applyCols(target: Col[]) {
		switching = true;
		clearTimeout(switchTimer);
		switchTimer = setTimeout(() => (switching = false), ms(1000));
		release();
		const removing = shown.filter((c) => !target.some((t) => t.id === c.id));
		if (removing.length && !reducedMotion()) {
			// staying columns keep their place, removed ones slide out first
			pendingOuts = cells().filter((el) => removing.some((c) => c.id === el.dataset.col)).length;
			pendingCols = target;
			pendingBefore = new Map(cells().map((el) => [el.dataset.cell!, el.getBoundingClientRect()]));
			shown = shown.filter((c) => target.some((t) => t.id === c.id));
			releaseTimer = setTimeout(release, ms(600));
			if (pendingOuts === 0) release();
			return;
		}
		const before = reducedMotion()
			? null
			: new Map(cells().map((el) => [el.dataset.cell!, el.getBoundingClientRect()]));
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
		const col = (e.target as Element | null)?.closest<HTMLElement>('[data-col]')?.dataset.col;
		const sem = col === 'SE1' ? 'S1' : col === 'SE2' ? 'S2' : null;
		if (sem) openCourseSheet(id, { period: sem, assignmentIds: [] });
		else openCourseSheet(id);
	}
</script>

<svelte:head><title>Grades · Skylight</title></svelte:head>
<svelte:window onresize={measurePill} />
<ExamWhatIfPopup />

<div class="page" class:swapping>
	<header>
		<div class="title">
			<h1>Grades</h1>
			{#if anyWi || confirmReset}
				{#if confirmReset}
					<span class="rsask" role="group" aria-label="Reset all what-ifs" in:fade={{ duration: ms(160) }}>
						<span class="small muted">Clear what-ifs in every class?</span>
						<button class="btn" type="button" use:focusNow onclick={() => (confirmReset = false)}>Cancel</button>
						<button class="btn rsgo" type="button" onclick={resetAll}>Reset</button>
					</span>
				{:else}
					<button class="rsb" type="button" aria-label="Reset all what-ifs" title="Reset all what-ifs" in:fade={{ duration: ms(160) }} onclick={() => (confirmReset = true)}
						><Icon name="reset" size={16} /></button
					>
				{/if}
			{/if}
		</div>
		<div class="seg" role="radiogroup" aria-label="Which semester's columns to show" bind:this={seg}>
			<span
				class="glide"
				class:ready={pillReady}
				aria-hidden="true"
				style:width="{pill.w}px"
				style:transform="translateX({pill.x}px)"
			></span>
			{#each VIEWS as [v, label] (v)}
				<button class="btn" role="radio" aria-checked={(phone ? pview : view) === v} onclick={() => setView(v)}
					>{label}</button
				>
			{/each}
		</div>
	</header>

	<div class="card" bind:this={card}>
		<div class="scroll" class:switching bind:this={scrollEl}>
			<div
				class="thead"
				aria-hidden="true"
				bind:this={theadEl}
				style:grid-template-columns={rowTemplate}
				style:min-width="{rowMinWidth}px"
				style:--cols={tracks}
			>
				<span></span><span>Class</span>
				<span class="vals">
					<!-- keyed on col.id so only columns appearing animate, not the rows below -->
					{#each shown as col, ci (col.id)}
						<span
							class="r"
							data-cell="h|{col.id}"
							data-col={col.id}
							in:colIn={{ sem: col.sem, delay: Math.min(ci * 24, 180) }}
							onoutroend={outroEnded}
							out:colOut={{ sem: col.sem }}>{col.label}</span
						>
					{/each}
				</span>
			</div>
			<div
				class="cascade"
				role="presentation"
				onkeydown={onKey}
				bind:this={cascadeEl}
				onpointerover={onHover}
				onpointermove={onHover}
				onpointerleave={onLeave}
				onfocusin={onFocusIn}
				onfocusout={onFocusOut}
			>
				<div
					class="rowhi"
					class:on={hi.on}
					class:snap={hi.snap}
					class:end={hi.end}
					class:ring={app.incognito}
					bind:this={hiEl}
					style:transform="translateY({hi.top}px)"
					style:height="{hi.height}px"
					aria-hidden="true"
				>
					{#key hi.n}<i class="bar"></i>{/key}
				</div>
				{#each rows as r, ri (r.c.id)}
					<a
						class="trow"
						class:incog={app.incognito}
						class:nodecoy={app.decoys === false}
						href="/app/courses/{r.c.id}"
						data-sheet-link
						aria-label={rowLabel(r.c, r.period)}
						onclick={(e) => openRow(e, r.c.id)}
						style:grid-template-columns={rowTemplate}
						style:min-width="{rowMinWidth}px"
						style:--cols={tracks}
						class:tight={phone && tight}
						style:--rpad="{phone ? phonePad : rowPad}px"
							style:--ri={Math.min(ri, 12)}
					>
						<span class="per" title="Class period">{r.period ?? '–'}</span>
						<span class="name">
							<span class="nm" use:fadeLong>{prettyCourse(r.c.name)}</span>
							{#if isWhatIf(r.c.id)}<em class="tag">what-if</em>{/if}
							{#if emptyDc.has(r.c.id)}<button class="tag addit" type="button" title="No grade in Skyward yet. Add it" onclick={(e) => addFor(e, r.c)}>No grade in Skyward yet. Add it</button>{/if}
							{#if r.c.missingAssignments}<em class="tag miss">{r.c.missingAssignments} missing</em
								>{/if}
						</span>
						<div class="vals">
							{#each shown as col, ci (col.id)}
								{@const v = valueFor(r.c, col.id)}
								{@const dv = decoyPct(`${r.c.id}|${col.id}`)}
								{@const adj = v == null ? null : adjOf(r.c, col.id)}
								<span
									class="chip"
									class:empty={v == null}
									class:adj={!!adj}
									title={adj ? `Adjusted by teacher. ${overrideNote(adj)}.` : undefined}
									style:color={gradeColor(v)}
									in:colIn={{ sem: col.sem, delay: Math.min(ri * 7 + ci * 24, 180), pop: true }}
									onoutroend={outroEnded}
									out:colOut={{ sem: col.sem }}
									data-label={col.label}
									data-cell="{r.c.id}|{col.id}"
									data-col={col.id}
									>
										<span class="rv"
											>{#if v == null}<i class="dash" aria-hidden="true"></i>{:else}<b class="letter">{letter(v)}</b>{fmtV(v)}{#if adj}<i class="adjm" aria-hidden="true"></i>{/if}{/if}</span
										>{#if v != null && app.decoys !== false}<span class="dc" aria-hidden="true" style:color={gradeColor(dv)}>{fmtV(dv)}</span>{/if}
									</span
								>
							{/each}
						</div>
					</a>
				{/each}
				{#if rows.length === 0}<p class="muted empty">No classes yet.</p>{/if}
			</div>
		</div>
	</div>
</div>

<style>
	/* fixed to the viewport minus shell/page padding (16+16 shell, 6+40 main, 78px like home) so only the rows scroll */
	.page {
		display: flex;
		flex-direction: column;
		height: max(calc(100dvh - 78px), 420px);
		min-height: 0;
	}
	header {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		flex-wrap: wrap;
		/* right padding clears the floating feedback and incognito buttons */
		padding-right: 52px;
		margin-bottom: 16px;
	}
	h1 {
		margin: 0;
	}
	.title {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 10px;
	}
	.rsb {
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		padding: 0;
		border-radius: 999px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text-2);
		cursor: pointer;
		transition:
			color 0.2s ease,
			border-color 0.2s ease;
	}
	@media (hover: hover) {
		.rsb:hover {
			color: var(--text);
			border-color: var(--text-3);
		}
	}
	.rsb:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.rsask {
		display: inline-flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px;
	}
	.small {
		font-size: var(--fs-sm);
	}
	.rsgo {
		color: var(--bad);
		border-color: color-mix(in srgb, var(--bad) 45%, var(--border));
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
		border-radius: var(--radius-md);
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
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}
	.scroll {
		flex: 1;
		min-height: 0;
		overflow: auto;
	}
	/* x only, so a vertical bar that's already there doesn't vanish and shift the rows */
	.scroll.switching {
		overflow-x: hidden;
	}
	/* gap between rows, not a border - a border read as a stray line through the row above once rows got taller */
	.cascade {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 5px;
	}
	/* one shared highlight, top/height are set in js from the hovered row, the transition makes it glide */
	.rowhi {
		position: absolute;
		left: 0;
		right: 0;
		top: 0;
		z-index: 0;
		border-radius: var(--radius-md);
		background: var(--surface-2);
		box-shadow: var(--shadow);
		opacity: 0;
		pointer-events: none;
		/* .cascade > * in motion.css uses fill both, which would pin transform and override the js position */
		animation: none;
		transition:
			transform 0.35s cubic-bezier(0.3, 1.25, 0.5, 1),
			height 0.35s cubic-bezier(0.3, 1.25, 0.5, 1),
			opacity 0.18s ease;
	}
	.rowhi.on {
		opacity: 1;
	}
	/* faint inset ring so it reads as a pane, incognito only */
	.rowhi.ring {
		box-shadow: inset 0 0 0 1px var(--border), var(--shadow);
	}
	/* the spring overshoots, past the last row it briefly grows the list and flashes a scrollbar */
	.rowhi.end {
		transition-timing-function: cubic-bezier(0.2, 0.8, 0.3, 1), cubic-bezier(0.2, 0.8, 0.3, 1), ease;
	}
	.rowhi.snap {
		transition: opacity 0.18s ease;
	}
	/* accent bar rides along with the highlight */
	.rowhi .bar {
		position: absolute;
		left: 2px;
		top: 10px;
		bottom: 10px;
		width: 3px;
		border-radius: 3px;
		background: var(--accent);
		animation: baropen 0.25s cubic-bezier(0.3, 1.4, 0.5, 1) both;
	}
	@keyframes baropen {
		from {
			opacity: 0;
			transform: scaleY(0.35);
		}
		to {
			opacity: 1;
			transform: scaleY(1);
		}
	}
	:global(:root[data-motion='reduce']) .rowhi {
		transition: opacity 0.12s ease;
	}
	.vals {
		display: contents;
	}
	.thead,
	.trow {
		display: grid;
		gap: 24px;
		align-items: center;
	}
	.thead {
		font-size: var(--fs-sm);
		color: var(--text-3);
		padding: 0 10px 12px;
		white-space: nowrap;
		/* opaque so rows scroll under it, the header stays frozen */
		position: sticky;
		top: 0;
		z-index: 1;
		background: var(--surface);
	}
	.trow {
		position: relative;
		z-index: 1;
		padding: var(--rpad, 11px) 10px var(--rpad, 11px) 16px;
		border-radius: var(--radius-md);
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
		width: 28px;
		height: 28px;
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		color: var(--text-2);
		font-size: var(--fs-sm);
		font-weight: 650;
		font-variant-numeric: tabular-nums;
	}
	.name {
		display: flex;
		align-items: center;
		min-width: 0;
		white-space: nowrap;
		font-size: var(--fs-md);
		font-weight: 600;
	}
	.nm { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
	.tag {
		flex: none;
		font-style: normal;
		font-size: var(--fs-sm);
		margin-left: 8px;
		color: var(--text-3);
	}
	.tag.miss {
		color: var(--bad);
	}
	.addit { flex: 0 1 auto; min-width: 0; padding: 2px 7px; border: 1px solid var(--border); border-radius: 999px; background: var(--surface-2); color: var(--text-2); overflow: hidden; text-overflow: ellipsis; font-family: inherit; font-weight: 600; cursor: pointer; transition: color 0.2s ease, border-color 0.2s ease; }
	.addit:hover { color: var(--text); border-color: var(--text-3); }
	.addit:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
	/* same centring as the chips beneath, so labels sit over their values */
	.r {
		text-align: center;
	}

	.chip {
		display: grid;
		place-items: center;
		/* rem so it matches CONTENT_H, which scales with the root font */
		height: 1.875rem;
		font-size: var(--fs-lg);
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		position: relative;
		/* always on, not just under .incog, or the filter and transition switch on in the same frame and snap */
		transition: filter 0.2s ease;
	}
	.chip.empty .rv {
		opacity: 0.5;
	}
	.chip.adj .rv { position: relative; }
	.adjm {
		position: absolute;
		top: 2px;
		right: -7px;
		width: 5px;
		height: 5px;
		border-radius: 50%;
		background: var(--text-3);
	}
	/* never shown, the percent stands alone */
	.letter {
		display: none;
	}
	/* drawn bar, not the "–" glyph, which sat low enough in its line box to read as an underscore */
	.dash {
		display: block;
		width: 12px;
		height: 3px;
		border-radius: 2px;
		background: currentColor;
	}

	/* p only, a bare .empty also hit .chip.empty and made blank cells 48px tall, so row height depended on which cells were blank */
	p.empty {
		padding: 24px 8px;
		text-align: center;
	}

	/* incognito: the real value and a seeded decoy percent share the chip, blur eases in while they crossfade */
	/* :active reveals too so press-and-hold works on a phone, targets .chip because .vals is display:contents here and filter skips unpainted boxes */
	/* with decoys off (.nodecoy) the real value just stays under the blur */
	.rv {
		display: grid;
		place-items: center;
		transition: opacity 0.2s ease;
	}
	.dc {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		opacity: 0;
		pointer-events: none;
		transition: opacity 0.2s ease;
	}
	/* a blank stays a blank, nothing to hide */
	.trow.incog:not(:is(:hover, :focus, :focus-within, :active)) .chip:not(.empty) {
		filter: blur(7px);
	}
	.trow.incog:not(.nodecoy):not(:is(:hover, :focus, :focus-within, :active)) .chip:not(.empty) .rv {
		opacity: 0;
	}
	.trow.incog:not(:is(:hover, :focus, :focus-within, :active)) .dc {
		opacity: 1;
	}
	.swapping .chip,
	.swapping .rv,
	.swapping .dc {
		transition-duration: 0.55s;
		transition-timing-function: cubic-bezier(0.25, 0.8, 0.3, 1);
		transition-delay: calc(var(--ri, 0) * 24ms);
	}
	:global(:root[data-motion='reduce']) .chip,
	:global(:root[data-motion='reduce']) .rv,
	:global(:root[data-motion='reduce']) .dc {
		transition: none;
	}

	/* shell/main padding shrink with the viewport (see +layout.svelte, bottom nav adds 84px) */
	@media (max-width: 1024px) {
		.page {
			height: max(calc(100dvh - 60px), 420px);
		}
	}
	@media (max-width: 760px) {
		/* shell pads 12 + 84 (bottom nav), main 6 + 40, the 40 is pulled back so the rows end right above the nav */
		.page {
			height: max(calc(100dvh - 102px), 420px);
			margin-bottom: -40px;
		}
	}
	@media (max-width: 760px) {
		header {
			flex-wrap: wrap;
		}
		/* chips are right-aligned here, so the labels follow */
		.thead .r {
			text-align: right;
		}
		.seg {
			gap: 4px;
		}
		.seg .btn {
			padding: 6px 12px;
		}
		/* no container on a phone, the rows sit free on the page and --rpad splits the leftover height between them */
		.card {
			background: none;
			border: 0;
			box-shadow: none;
			border-radius: 0;
			padding: 0;
		}
		/* the card has no fill here, so the frozen header matches the page instead of --surface */
		.thead {
			background: var(--bg);
		}
		.thead,
		.trow {
			grid-template-columns: 24px minmax(0, 1fr) auto !important;
			min-width: 0 !important;
		}
		.cascade {
			display: flex;
			flex-direction: column;
			gap: 0;
		}
		.trow {
			column-gap: 10px;
			align-items: center;
			padding: var(--rpad, 15px) 6px;
			border: 0;
			border-top: 1px solid var(--border);
			border-radius: 0;
		}
		.cascade .trow:first-child {
			border-top: 0;
		}
		.trow .per {
			width: 24px;
			height: 24px;
			flex: none;
		}
		.trow .name {
			display: flex;
			align-items: center;
			min-width: 0;
			font-size: var(--fs-base);
			text-overflow: clip;
		}
		.nm {
			text-overflow: clip;
		}
		.nm:global(.long) {
			mask-image: linear-gradient(to right, #000 calc(100% - 28px), transparent);
		}
		.trow .tag {
			flex: none;
			margin-left: 6px;
		}
		.thead .vals,
		.trow .vals {
			display: grid;
			grid-template-columns: repeat(var(--cols, 1), 42px);
			column-gap: 6px;
		}
		.trow .chip {
			display: flex;
			justify-content: flex-end;
			text-align: right;
			font-size: var(--fs-md);
			height: auto;
		}
		.trow .rv {
			display: flex;
			justify-content: flex-end;
		}
		/* invisible two-digit ghost so a blank takes a grade's width */
		.chip.empty .rv {
			position: relative;
		}
		.chip.empty .rv::before {
			content: '00';
			visibility: hidden;
		}
		.chip.empty .dash {
			position: absolute;
			right: 0;
			top: 50%;
			margin-top: -1.5px;
		}
		.dc {
			justify-content: flex-end;
		}
		.trow.tight .chip {
			font-size: var(--fs-base);
			line-height: 1.2;
		}
	}
</style>
