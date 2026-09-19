<script lang="ts">
	import { tick } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import CountUp from '$lib/components/CountUp.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import PctInput from '$lib/components/PctInput.svelte';
	import { gradeColor } from '$lib/color';
	import { ms } from '$lib/motion';
	import { app } from '$lib/state.svelte';
	import { courseGrade, fmtPct, isoToday, prettyCourse } from '$lib/derive';
	import {
		PLANO_GPA_CONFIG as CFG,
		basePoints,
		computeGpaReport,
		countsInGpa,
		headline,
		priorGpaCourses,
		schoolYearOf,
		semesterFinished,
		weightedPoints,
		type GpaCourse
	} from '@skylight/core';

	// gpa policy is configured in @skylight/core, not a user setting
	const snap = $derived(app.snapshot);
	const history = $derived(snap?.academicHistory ?? null);
	const today = isoToday();
	const schoolYear = schoolYearOf(today);

	type Row = GpaCourse & { sem: 'S1' | 'S2' };

	const current = $derived<Row[]>(
		(snap?.courses ?? []).flatMap((c) =>
			(['S1', 'S2'] as const)
				.map((sem) => ({
					name: c.name,
					sem,
					percent: courseGrade(c, sem, app.whatIf[c.id], app.overall[c.id]),
					credit: 0.5,
					finished: semesterFinished(c, sem, today)
				}))
				.filter((x) => x.percent != null)
		)
	);
	const prior = $derived<GpaCourse[]>(history ? priorGpaCourses(history, schoolYear) : []);
	const report = $derived(computeGpaReport(current, prior));
	// this year alone, same math with an empty prior list
	const thisYearReport = $derived(computeGpaReport(current, []));

	const fmt = (n: number | null) => (n == null ? '–' : n.toFixed(2));
	const counted = $derived(current.filter((c) => countsInGpa(c)));
	const priorTerms = $derived(history?.terms.filter((t) => t.schoolYear !== schoolYear) ?? []);
	const g = (n: number | null | undefined) => (n == null ? '–' : String(n));
	const levelLabel = (name: string) =>
		({ ap: 'AP', honors: 'Honors', regular: 'Regular' })[CFG.classify(name)] ?? 'Regular';

	// one tab per prior school year, a year with nothing graded gets no tab
	type Term = NonNullable<typeof history>['terms'][number];
	type HistCourse = Term['courses'][number];
	const yearKey = (t: Term) => `${t.schoolYear}\u0000${t.school}`;

	// skyward lists one row per section enrollment, so a mid-year schedule change gives two rows with the same name, each with only its semesters
	// priorGpaCourses() already sums those right, this merge is just so the table shows one row per class (first non-null per period wins)
	function mergeSections(courses: HistCourse[]): HistCourse[] {
		const byName = new Map<string, HistCourse>();
		for (const c of courses) {
			const existing = byName.get(c.name);
			if (!existing) {
				byName.set(c.name, { ...c, grades: { ...c.grades } });
				continue;
			}
			for (const [period, val] of Object.entries(c.grades)) {
				if (val != null && existing.grades[period] == null) existing.grades[period] = val;
			}
			if (!existing.length && c.length) existing.length = c.length;
		}
		return [...byName.values()];
	}

	const yearTabs = $derived(
		priorTerms
			.map((t) => ({ ...t, courses: mergeSections(t.courses) }))
			.filter((t) => t.courses.some((c) => Object.values(c.grades).some((v) => v != null)))
			.sort((a, b) => b.schoolYear.localeCompare(a.schoolYear))
	);

	// one accordion per year with fall/spring blocks, shared by desktop and phone
	// semester gpa is a plain mean of weightedPoints over counting courses, same as the tiles above
	interface AccCourse {
		name: string;
		level: string;
		rank: boolean;
		counted: boolean;
		percent: number;
		weighted: string;
	}
	interface AccSem {
		id: string;
		label: string;
		current: boolean;
		gpa: number | null;
		courses: AccCourse[];
	}
	interface AccYear {
		id: string;
		label: string;
		school: string | null;
		current: boolean;
		gpa: number | null;
		semesters: AccSem[];
	}
	type Entry = { name: string; percent: number; school?: string };
	const toAccCourse = (e: Entry): AccCourse => ({
		name: e.name,
		level: levelLabel(e.name),
		rank: CFG.countsForRank(e.name),
		counted: countsInGpa(e),
		percent: e.percent,
		weighted: weightedPoints(e.name, e.percent).toFixed(2)
	});
	function semGpa(courses: readonly Entry[]): number | null {
		const vals = courses.filter((c) => countsInGpa(c)).map((c) => weightedPoints(c.name, c.percent));
		return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
	}

	const currentSems = $derived.by(() => {
		const sems: AccSem[] = [];
		for (const [sem, label] of [['S1', 'Fall'], ['S2', 'Spring']] as const) {
			const rows = current.filter((c) => c.sem === sem).map((c) => ({ ...c, percent: c.percent! }));
			if (!rows.length) continue;
			sems.push({
				id: `cur-${sem}`,
				label,
				current: rows.some((r) => r.finished === false),
				gpa: semGpa(rows),
				courses: rows.map(toAccCourse)
			});
		}
		return sems;
	});
	const currentYear = $derived<AccYear | null>(
		currentSems.length
			? {
					id: 'cur',
					label: schoolYear,
					school: null,
					current: true,
					gpa: semGpa(current.map((c) => ({ ...c, percent: c.percent! }))),
					semesters: currentSems
				}
			: null
	);
	const priorAccYears = $derived<AccYear[]>(
		yearTabs.map((t) => {
			const of = (p: 'S1' | 'S2'): Entry[] =>
				t.courses.filter((c) => c.grades[p] != null).map((c) => ({ name: c.name, percent: c.grades[p]!, school: t.school }));
			const s1 = of('S1');
			const s2 = of('S2');
			const id = yearKey(t);
			const sems: AccSem[] = [];
			if (s1.length) sems.push({ id: `${id}-S1`, label: 'Fall', current: false, gpa: semGpa(s1), courses: s1.map(toAccCourse) });
			if (s2.length) sems.push({ id: `${id}-S2`, label: 'Spring', current: false, gpa: semGpa(s2), courses: s2.map(toAccCourse) });
			return { id, label: t.schoolYear, school: t.school, current: false, gpa: semGpa([...s1, ...s2]), semesters: sems };
		})
	);
	const accYears = $derived<AccYear[]>(currentYear ? [currentYear, ...priorAccYears] : priorAccYears);

	// a year row opens its breakdown in a popup, same open/close/focus pattern as the admin "view all" popups
	let historyYear = $state<AccYear | null>(null);
	let historyPanel = $state<HTMLDivElement | null>(null);
	let historyOpener: HTMLElement | null = null;
	function openYear(y: AccYear, e: MouseEvent) {
		historyOpener = e.currentTarget as HTMLElement;
		historyYear = y;
		void tick().then(() => historyPanel?.focus());
	}
	function closeYear() {
		historyYear = null;
		historyOpener?.focus();
		historyOpener = null;
	}
	// overall what-if: type a nine-weeks or exam percent per class and the semester grades and gpa follow
	let wiOpen = $state(false);
	let wiPanel = $state<HTMLDivElement | null>(null);
	let wiOpener: HTMLElement | null = null;
	function openWi(e: MouseEvent) {
		wiOpener = e.currentTarget as HTMLElement;
		wiOpen = true;
		void tick().then(() => wiPanel?.focus());
	}
	function closeWi() {
		wiOpen = false;
		wiOpener?.focus();
		wiOpener = null;
	}
	const WI_COLS = ['NW1', 'NW2', 'SE1', 'S1', 'NW3', 'NW4', 'SE2', 'S2'] as const;
	const wiRows = $derived(
		(snap?.courses ?? []).filter((c) => countsInGpa(c)).map((c) => {
			const base = (id: string): number | null =>
				id.startsWith('SE') ? (c.grid[id]?.percent ?? null) : courseGrade(c, id, app.whatIf[c.id]);
			return { c, base };
		})
	);
	function onKeydown(e: KeyboardEvent) {
		if (e.key !== 'Escape') return;
		if (wiOpen) closeWi();
		else if (historyYear) closeYear();
	}

	// same popover pattern as AccountMenu
	let infoOpen = $state(false);
	let infoWrap = $state<HTMLSpanElement | null>(null);
	$effect(() => {
		if (!infoOpen) return;
		const away = (e: PointerEvent) => {
			if (!infoWrap?.contains(e.target as Node)) infoOpen = false;
		};
		document.addEventListener('pointerdown', away, true);
		return () => document.removeEventListener('pointerdown', away, true);
	});

	// accuracy note is behind an info button by the title, same popover as the rank one
	let noteOpen = $state(false);
	let noteWrap = $state<HTMLSpanElement | null>(null);
	$effect(() => {
		if (!noteOpen) return;
		const away = (e: PointerEvent) => {
			if (!noteWrap?.contains(e.target as Node)) noteOpen = false;
		};
		document.addEventListener('pointerdown', away, true);
		return () => document.removeEventListener('pointerdown', away, true);
	});

	// top and bottom scroll cues like ClassDetailSheet's, gated on scroll position since scrollHeight > clientHeight alone left the bottom cue stuck on
	// the whole page scrolls, so read window.scrollY
	let scrolledPastTop = $state(false);
	let pageOverflowing = $state(false);
	$effect(() => {
		if (typeof window === 'undefined') return;
		const check = () => {
			const doc = document.documentElement;
			scrolledPastTop = window.scrollY > 16;
			const atBottom = window.scrollY + window.innerHeight >= doc.scrollHeight - 1;
			const canScroll = doc.scrollHeight > window.innerHeight + 1;
			pageOverflowing = canScroll && !atBottom;
		};
		check();
		window.addEventListener('scroll', check, { passive: true });
		window.addEventListener('resize', check);
		const ro = new ResizeObserver(check);
		ro.observe(document.body);
		return () => {
			window.removeEventListener('scroll', check);
			window.removeEventListener('resize', check);
			ro.disconnect();
		};
	});

	const tiles = $derived<
		Array<{
			label: string;
			thisYear: number | null;
			big: number | null;
			small: number | null;
			hint: string;
		}>
	>([
		{
			label: 'Ranked',
			thisYear: headline(thisYearReport.ranked),
			big: headline(report.ranked),
			small: report.ranked.finished,
			hint: 'Core classes, including the semester in progress'
		},
		{
			label: 'Cumulative',
			thisYear: headline(thisYearReport.cumulative),
			big: headline(report.cumulative),
			small: report.cumulative.finished,
			hint: 'Including the semester in progress'
		},
		{
			label: 'Unweighted',
			thisYear: headline(thisYearReport.unweighted),
			big: headline(report.unweighted),
			small: report.unweighted.finished,
			hint: 'Including the semester in progress, no AP/honors bonus'
		}
	]);
</script>

<svelte:head><title>GPA · Skylight</title></svelte:head>
<svelte:window onkeydown={onKeydown} />

<div class="gpapage">
<div class="gpahead">
	<div>
		<h1 class="gpatitle">
			GPA
			<span
				class="info"
				role="group"
				bind:this={noteWrap}
				onmouseenter={() => (noteOpen = true)}
				onmouseleave={() => (noteOpen = false)}
			>
				<button
					class="infobtn"
					type="button"
					aria-expanded={noteOpen}
					aria-label="About these figures"
					onclick={() => (noteOpen = !noteOpen)}
					onfocus={() => (noteOpen = true)}
					onblur={() => (noteOpen = false)}><Icon name="info" size={16} /></button
				>
				{#if noteOpen}
					<span
						class="infopop notepop popup-surface"
						role="note"
						in:fly={{ y: 6, duration: ms(160), easing: cubicOut }}
						out:fade={{ duration: ms(100) }}
					>
						Skylight carries no liability if these figures are ever wrong, but they have been
						consistently and independently accurate.
					</span>
				{/if}
			</span>
			<button class="btn wibtn" type="button" onclick={openWi}>
				What-if{#if app.hasOverall()}<i class="wion" aria-hidden="true"></i>{/if}
			</button>
		</h1>
	</div>
	<p class="muted faint small subnote">The smaller number counts finished semesters only.</p>
	<!-- fades the page's own content as it scrolls up underneath the frozen header -->
	<i class="fade top" class:on={scrolledPastTop} aria-hidden="true"></i>
</div>

<div class="tiles stagger">
	{#each tiles as t (t.label)}
		<div class="card tile" class:incog={app.incognito} title={t.hint}>
			<span class="tyline faint num">This year <b>{fmt(t.thisYear)}</b></span>
			<strong class="num"><CountUp value={t.big} decimals={2} /></strong>
			<span class="label">{t.label}</span>
			<span class="companion num">{fmt(t.small)}</span>
		</div>
	{/each}
</div>

<div class="card desktop-only">
	<h2>This year</h2>
	{#if counted.length === 0}
		<p class="muted">No semester grades this year yet.</p>
	{:else}
		<table>
			<thead>
				<tr
					><th>Course</th><th>Level</th><th>Semester</th><th class="r">Grade</th><th class="r"
						>Unweighted</th
					><th class="r">Weighted</th><th class="c">
						<span class="rankhead">
							Rank
							<span
								class="info"
								role="group"
								bind:this={infoWrap}
								onmouseenter={() => (infoOpen = true)}
								onmouseleave={() => (infoOpen = false)}
							>
								<button
									class="infobtn"
									type="button"
									aria-expanded={infoOpen}
									aria-label="What counts toward GPA and rank"
									onclick={() => (infoOpen = !infoOpen)}
									onfocus={() => (infoOpen = true)}
									onblur={() => (infoOpen = false)}><Icon name="info" size={15} /></button
								>
								{#if infoOpen}
									<span
										class="infopop popup-surface"
										role="note"
										in:fly={{ y: 6, duration: ms(160), easing: cubicOut }}
										out:fade={{ duration: ms(100) }}
									>
										CBE/eSchools, advisory, and non-high school credit middle school classes are not
										counted. Core classes factor into the ranked GPA.
									</span>
								{/if}
							</span>
						</span>
					</th></tr
				>
			</thead>
			<tbody>
				{#each counted as c (c.name + c.sem)}
					<tr class:incog={app.incognito}>
						<td>{prettyCourse(c.name)}</td>
						<td class="muted">{levelLabel(c.name)}</td>
						<td class="muted"
							>{c.sem}{#if c.finished === false}<em class="tag">in progress</em>{/if}</td
						>
						<td class="r num" style:color={gradeColor(c.percent)}>{fmtPct(c.percent)}</td>
						<td class="r num">{basePoints(c.percent!).toFixed(1)}</td>
						<td class="r num">{weightedPoints(c.name, c.percent!).toFixed(1)}</td>
						<td class="c">{CFG.countsForRank(c.name) ? '✓' : ''}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
</div>

<!-- shared by desktop and phone: a row per year, clicking opens its breakdown in the popup below -->
{#snippet yearList(years: AccYear[])}
	{#each years as y (y.id)}
		<button type="button" class="card yr" onclick={(e) => openYear(y, e)}>
			<span class="ytitle">
				<strong>{y.label}</strong>
				<span class="ysub faint">
					{#if y.current}In progress{:else if y.school}{y.school}{/if}
				</span>
			</span>
			<span class="ygpa"><span class="num">{fmt(y.gpa)}</span><span class="faint">GPA</span></span>
			<span class="chev"><Icon name="arrow" size={15} /></span>
		</button>
	{/each}
{/snippet}

<div class="desktop-only histbox">
	{#if priorAccYears.length}
		<h2 class="sect">Academic history</h2>
		<div class="acc" class:incog={app.incognito}>
			{@render yearList(priorAccYears)}
		</div>
	{:else if snap && !history}
		<p class="faint small">
			Academic history couldn't be read on the last sync, so prior years aren't included.
		</p>
	{/if}
</div>

<!-- phone-only: this year folds into the same list, no room for a separate table -->
<div class="mobile-only">
	<div class="acc" class:incog={app.incognito}>
		{@render yearList(accYears)}
	</div>
</div>

<!-- fades content into the background above the viewport edge (above the bottom nav on a phone) -->
<!-- fixed, not sticky, since the whole page scrolls, pageOverflowing accounts for scroll position (see $effect above) -->
<i class="fade bottom" class:on={pageOverflowing} aria-hidden="true"></i>
</div>

{#if wiOpen}
	<div class="popup-backdrop" aria-hidden="true" onclick={closeWi} transition:fade={{ duration: ms(200) }}></div>
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -- escape closes it from the window keydown -->
	<div class="wrap" onclick={(e) => e.target === e.currentTarget && closeWi()}>
		<div
			class="panel wide popup-surface"
			role="dialog"
			aria-modal="true"
			aria-labelledby="wi-popup-title"
			bind:this={wiPanel}
			tabindex="-1"
			transition:fly={{ y: 16, duration: ms(260), easing: cubicOut }}
		>
			<div class="phead">
				<div>
					<h2 id="wi-popup-title">What-if</h2>
					<p class="faint small ysubtitle">
						Type a nine-weeks or exam grade and the semester grades and GPA above update. Nothing is saved.
					</p>
				</div>
				<button class="close" type="button" onclick={closeWi} aria-label="Close"><Icon name="x" size={18} /></button>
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
						{#each wiRows as r (r.c.id)}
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
{/if}

{#if historyYear}
	<div class="popup-backdrop" aria-hidden="true" onclick={closeYear} transition:fade={{ duration: ms(200) }}></div>
	<!-- the wrap covers the backdrop, so a click on its own padding is the outside click -->
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -- escape closes it from the window keydown -->
	<div class="wrap" onclick={(e) => e.target === e.currentTarget && closeYear()}>
		<div
			class="panel popup-surface"
			role="dialog"
			aria-modal="true"
			aria-labelledby="history-popup-title"
			bind:this={historyPanel}
			tabindex="-1"
			transition:fly={{ y: 16, duration: ms(260), easing: cubicOut }}
		>
			<div class="phead">
				<div>
					<h2 id="history-popup-title">{historyYear.label}</h2>
					<p class="faint small ysubtitle">
						{#if historyYear.current}In progress{:else if historyYear.school}{historyYear.school}{/if}
					</p>
				</div>
				<button class="close" type="button" onclick={closeYear} aria-label="Close"
					><Icon name="x" size={18} /></button
				>
			</div>
			<div class="scroll" class:incog={app.incognito}>
				{#each historyYear.semesters as s (s.id)}
					<section class="sem" aria-label="{s.label} {historyYear.label}">
						<header class="shead">
							<span>{s.label}{#if s.current}<em class="inprog">In progress</em>{/if}</span>
							<span class="num sgpa">{fmt(s.gpa)}</span>
						</header>
						<div class="chead">
							<span>Course</span><span class="c">Rk</span><span class="r">Grade</span><span class="r">Pts</span>
						</div>
						{#each s.courses as c (c.name)}
							<div class="crow" class:off={!c.counted} title={c.counted ? undefined : 'Not counted in GPA'}>
								<span class="cname">
									{prettyCourse(c.name)}
									{#if c.level !== 'Regular'}<em class="levelchip">{c.level}</em>{/if}
								</span>
								<span class="c">{c.rank && c.counted ? '✓' : '–'}</span>
								<span class="r num faint">{fmtPct(c.percent)}</span>
								<span class="r num" style:color={c.counted ? gradeColor(c.percent) : undefined}>{c.counted ? c.weighted : '–'}</span>
							</div>
						{/each}
					</section>
				{/each}
			</div>
		</div>
	</div>
{/if}

<style>
	/* frozen while the page scrolls, plain top:0 sticks it to the viewport, padding/margin pair keeps the resting height */
	.gpahead {
		position: sticky;
		top: 0;
		z-index: 5;
		display: flex;
		justify-content: space-between;
		align-items: flex-end;
		gap: 16px;
		background: var(--bg);
		padding: 8px 0;
		margin: -8px 0 16px;
	}
	.subnote {
		margin: 0;
		/* right padding clears the floating feedback and incognito buttons */
		padding: 6px 52px 6px 12px;
		text-align: right;
		flex: none;
		min-width: 32ch;
	}
	.gpatitle {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	/* opens down and to the right of the title, not leftward like the rank one in the table */
	.infopop.notepop {
		right: auto;
		left: -8px;
		font-size: 0.82rem;
		font-weight: 400;
	}
	.tyline {
		font-size: 0.72rem;
		margin-bottom: 2px;
	}
	.tyline b {
		font-weight: 700;
		color: var(--text-2);
	}
	.tiles {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 16px;
		margin-bottom: 16px;
	}
	.tile {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 4px;
		min-height: 150px;
	}
	.tile strong {
		font-size: 2.1rem;
		font-weight: 600;
		line-height: 1.1;
	}
	.tile .label {
		color: var(--text-2);
		font-size: 0.9rem;
	}
	.tile .companion {
		color: var(--text-3);
		font-size: 0.8rem;
		margin-top: 6px;
	}
	.sect {
		margin: 24px 0 12px;
	}
	.small {
		font-size: 0.8rem;
		margin: 14px 0 0;
	}
	th.c,
	td.c {
		text-align: center;
	}
	.rankhead {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}
	.info {
		position: relative;
		display: inline-flex;
	}
	.infobtn {
		display: grid;
		place-items: center;
		width: 20px;
		height: 20px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: none;
		color: var(--text-3);
		cursor: pointer;
		font-weight: 400;
		text-transform: none;
		letter-spacing: 0;
	}
	.infobtn:hover {
		color: var(--text);
		background: var(--surface-2);
	}
	.infopop {
		position: absolute;
		z-index: 10;
		top: calc(100% + 8px);
		right: -8px;
		width: 260px;
		padding: 12px 14px;
		font-size: 0.8rem;
		font-weight: 400;
		text-align: left;
		text-transform: none;
		letter-spacing: normal;
		color: var(--text-2);
		line-height: 1.45;
	}
	@media (max-width: 700px) {
		.infopop {
			right: auto;
			left: -180px;
		}
		.infopop.notepop {
			left: -8px;
		}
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
	.mobile-only {
		display: none;
	}
	@media (max-width: 700px) {
		.gpahead {
			flex-direction: column;
			align-items: stretch;
			gap: 2px;
		}
		.subnote {
			min-width: 0;
			margin: 0 0 14px;
			padding: 0 52px 0 0;
			text-align: left;
		}
		.tiles {
			grid-template-columns: repeat(3, 1fr);
			gap: 10px;
		}
		.tile {
			min-height: 0;
			padding: 22px 12px 20px;
		}
		.tile strong {
			font-size: 2.5rem;
			letter-spacing: -0.035em;
		}
		.tile .companion {
			font-size: 0.72rem;
		}
		.desktop-only {
			display: none;
		}
		.mobile-only {
			display: block;
		}
	}

	/* visibility is handled by the mobile-only/desktop-only wrapper, so an unconditional display is safe here */
	/* year buttons side by side and wrapping, 220px minimum, auto-fit (not auto-fill) so leftover width goes to existing buttons */
	/* page is at least a viewport tall (78px of shell padding like grades), history buttons stretch to the bottom */
	@media (min-width: 701px) {
		.gpapage {
			display: flex;
			flex-direction: column;
			min-height: max(calc(100dvh - 78px), 420px);
		}
	}
	@media (min-width: 701px) {
		.histbox {
			flex: 1;
			display: flex;
			flex-direction: column;
		}
		.histbox .acc {
			flex: 1;
			grid-auto-rows: minmax(64px, 1fr);
		}
	}
	.acc {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
		align-items: stretch;
		gap: 10px;
		margin-top: 16px;
	}
	/* the row is the button, clicking opens the popup so there's no open/closed state here */
	.yr {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		padding: 14px 16px;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
		transition: border-color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease;
	}
	.yr:hover {
		border-color: var(--text-3);
		transform: translateY(-1px);
		box-shadow: var(--shadow);
	}
	.yr:focus-visible {
		outline: 2px solid var(--text-3);
		outline-offset: 2px;
	}
	.ytitle {
		flex: 1 1 auto;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.ytitle strong {
		font-size: 1.05rem;
		font-weight: 700;
	}
	.ysub {
		font-size: 0.75rem;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.ygpa {
		display: flex;
		align-items: baseline;
		gap: 6px;
		font-size: 0.7rem;
	}
	.ygpa .num {
		font-size: 1.15rem;
		font-weight: 700;
		color: var(--text);
	}
	/* plain forward arrow, same "leads somewhere" cue as settings' category rows */
	.chev {
		display: flex;
		flex: none;
		color: var(--text-3);
	}

	/* year popup, same shape as the admin "view all" popups */
	.wrap {
		position: fixed;
		inset: 0;
		z-index: 40;
		display: grid;
		place-items: center;
		padding: 24px;
	}
	.panel {
		width: min(560px, 100%);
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
	.ysubtitle {
		margin: 2px 0 0;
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
	.panel.wide {
		width: min(1000px, 100%);
	}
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
	.scroll {
		min-height: 0;
		overflow-y: auto;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
		align-content: start;
		gap: 10px;
	}
	.sem {
		min-width: 0;
		padding: 10px 10px 6px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: 12px;
	}
	.shead {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		margin-bottom: 6px;
		font-size: 0.78rem;
		font-weight: 700;
		color: var(--text-2);
	}
	.sgpa {
		font-size: 0.9rem;
		color: var(--text);
	}
	.inprog {
		margin-left: 8px;
		font-style: normal;
		font-size: 0.7rem;
		font-weight: 600;
		color: var(--warn);
	}
	/* denser rows, a popup can pack courses tighter since it doesn't compete for page height */
	.chead,
	.crow {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 20px 44px 36px;
		align-items: center;
		gap: 6px;
	}
	.chead {
		padding: 0 0 3px;
		font-size: 0.64rem;
		color: var(--text-3);
		border-bottom: 1px solid var(--border);
	}
	.crow {
		padding: 5px 0;
		font-size: 0.78rem;
	}
	.crow + .crow {
		border-top: 1px solid var(--border);
	}
	/* grayed out, not hidden, so you can still see what the school recorded */
	.crow.off {
		opacity: 0.45;
	}
	.cname {
		min-width: 0;
		font-weight: 500;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.levelchip {
		font-style: normal;
		font-size: 9px;
		font-weight: 800;
		letter-spacing: 0.02em;
		padding: 2px 5px;
		margin-left: 5px;
		border-radius: 5px;
		background: var(--surface);
		border: 1px solid var(--border);
		color: var(--text-2);
	}
	.chead .c,
	.crow .c {
		text-align: center;
	}
	.chead .r,
	.crow .r {
		text-align: right;
	}

	/* incognito: the three headline tiles blur their numbers as a unit, labels stay legible */
	/* year GPAs blur in the row list (.acc), an open popup's semester GPAs and course rows blur and reveal on hover/focus under .scroll */
	/* transition is on the plain selector, a selector that only exists once .incog is set has nothing to transition from */
	.tile .tyline,
	.tile strong,
	.tile .companion {
		transition: filter 0.2s ease;
	}
	.tile.incog .tyline,
	.tile.incog strong,
	.tile.incog .companion {
		filter: blur(6px);
	}
	.tile.incog:hover .tyline,
	.tile.incog:hover strong,
	.tile.incog:hover .companion,
	.tile.incog:focus-within .tyline,
	.tile.incog:focus-within strong,
	.tile.incog:focus-within .companion {
		filter: none;
	}
	tr .num {
		transition: filter 0.2s ease;
	}
	tr.incog .num {
		filter: blur(6px);
	}
	tr.incog:hover .num,
	tr.incog:focus-within .num {
		filter: none;
	}
	.acc .ygpa .num {
		transition: filter 0.2s ease;
	}
	.acc.incog .ygpa .num {
		filter: blur(6px);
	}
	.acc.incog .yr:hover .ygpa .num,
	.acc.incog .yr:focus-visible .ygpa .num {
		filter: none;
	}
	.scroll .sgpa,
	.scroll .crow .num {
		transition: filter 0.2s ease;
	}
	.scroll.incog .sgpa,
	.scroll.incog .crow .num {
		filter: blur(6px);
	}
	.scroll.incog .sem:hover .sgpa,
	.scroll.incog .sem:focus-within .sgpa,
	.scroll.incog .crow:hover .num,
	.scroll.incog .crow:focus-within .num {
		filter: none;
	}
	@media (prefers-reduced-motion: reduce) {
		.tile .tyline,
		.tile strong,
		.tile .companion,
		tr .num,
		.acc .ygpa .num,
		.scroll .sgpa,
		.scroll .crow .num {
			transition: none;
		}
	}

	.fade {
		pointer-events: none;
		opacity: 0;
		transition: opacity 0.2s ease;
	}
	.fade.on {
		opacity: 1;
	}
	/* sits where the header's box ends, so it tracks the sticky header's height at every breakpoint */
	.fade.top {
		position: absolute;
		left: 0;
		right: 0;
		top: 100%;
		height: 28px;
		background: linear-gradient(to bottom, var(--bg), transparent);
	}
	/* fixed, not sticky, the whole page scrolls under it, sits above the phone's 84px nav (see .shell in +layout.svelte) */
	.fade.bottom {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		height: 36px;
		z-index: 15;
		background: linear-gradient(to bottom, transparent, var(--bg));
	}
	/* desktop has no fades, the frozen header and plain page edge read fine there */
	@media (min-width: 761px) {
		.fade {
			display: none;
		}
	}
	@media (max-width: 760px) {
		.fade.bottom {
			bottom: 84px;
		}
	}
</style>
