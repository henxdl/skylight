<script lang="ts">
	import { tick } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import CountUp from '$lib/components/CountUp.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { gradeColor } from '$lib/color';
	import { ms } from '$lib/motion';
	import { app } from '$lib/state.svelte';
	import { courseGrade, fmtPct, isoToday, prettyCourse } from '$lib/derive';
	import {
		PLANO_GPA_CONFIG as CFG,
		basePoints,
		computeGpaReport,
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
					percent: courseGrade(c, sem, app.whatIf[c.id]),
					credit: 0.5,
					finished: semesterFinished(c, sem, today)
				}))
				.filter((x) => x.percent != null)
		)
	);
	const prior = $derived<GpaCourse[]>(history ? priorGpaCourses(history, schoolYear) : []);
	const report = $derived(computeGpaReport(current, prior));

	const fmt = (n: number | null) => (n == null ? '–' : n.toFixed(2));
	const counted = $derived(current.filter((c) => !CFG.excludedFromGpa(c.name)));
	const priorTerms = $derived(history?.terms.filter((t) => t.schoolYear !== schoolYear) ?? []);
	const g = (n: number | null | undefined) => (n == null ? '–' : String(n));
	const levelLabel = (name: string) =>
		({ ap: 'AP', honors: 'Honors', regular: 'Regular' })[CFG.classify(name)] ?? 'Regular';

	// one tab per prior school year, years with nothing graded get none
	type Term = NonNullable<typeof history>['terms'][number];
	type HistCourse = Term['courses'][number];
	const yearKey = (t: Term) => `${t.schoolYear}\u0000${t.school}`;

	// skyward lists one row per section, so a mid-year section change gives two partial rows for one class, merge them (first non-null per period wins)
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

	// phone-only: one accordion (year, fall/spring, courses) instead of the this-year table plus prior-year tabs
	interface AccCourse {
		name: string;
		level: string;
		rank: boolean;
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
		current: boolean;
		gpa: number | null;
		semesters: AccSem[];
	}
	const toAccCourse = (name: string, percent: number): AccCourse => ({
		name,
		level: levelLabel(name),
		rank: CFG.countsForRank(name),
		percent,
		weighted: weightedPoints(name, percent).toFixed(2)
	});
	function semGpa(courses: ReadonlyArray<{ name: string; percent: number | null | undefined }>): number | null {
		const vals = courses
			.filter((c): c is { name: string; percent: number } => c.percent != null && !CFG.excludedFromGpa(c.name))
			.map((c) => weightedPoints(c.name, c.percent));
		return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
	}

	const currentSems = $derived.by(() => {
		const sems: AccSem[] = [];
		for (const [sem, label] of [['S1', 'Fall'], ['S2', 'Spring']] as const) {
			const rows = current.filter((c) => c.sem === sem);
			if (!rows.length) continue;
			sems.push({
				id: `cur-${sem}`,
				label,
				current: rows.some((r) => r.finished === false),
				gpa: semGpa(rows),
				courses: rows.map((r) => toAccCourse(r.name, r.percent!))
			});
		}
		return sems;
	});
	const currentYear = $derived<AccYear | null>(
		currentSems.length
			? { id: 'cur', label: schoolYear, current: true, gpa: semGpa(current), semesters: currentSems }
			: null
	);
	const priorAccYears = $derived<AccYear[]>(
		yearTabs.map((t) => {
			const s1 = t.courses.filter((c) => c.grades.S1 != null).map((c) => ({ name: c.name, percent: c.grades.S1! }));
			const s2 = t.courses.filter((c) => c.grades.S2 != null).map((c) => ({ name: c.name, percent: c.grades.S2! }));
			const sems: AccSem[] = [];
			if (s1.length) sems.push({ id: `${t.schoolYear}-S1`, label: 'Fall', current: false, gpa: semGpa(s1), courses: s1.map((c) => toAccCourse(c.name, c.percent)) });
			if (s2.length) sems.push({ id: `${t.schoolYear}-S2`, label: 'Spring', current: false, gpa: semGpa(s2), courses: s2.map((c) => toAccCourse(c.name, c.percent)) });
			return { id: t.schoolYear, label: t.schoolYear, current: false, gpa: semGpa([...s1, ...s2]), semesters: sems };
		})
	);
	const accYears = $derived<AccYear[]>(currentYear ? [currentYear, ...priorAccYears] : priorAccYears);

	let openYearId = $state<string | null>(null);
	let openSemId = $state<string | null>(null);
	let accInited = false;
	$effect(() => {
		if (accInited || !accYears.length) return;
		accInited = true;
		openYearId = accYears[0]!.id;
		openSemId = accYears[0]!.semesters[0]?.id ?? null;
	});
	const toggleYear = (id: string) => (openYearId = openYearId === id ? null : id);
	const toggleSem = (id: string) => (openSemId = openSemId === id ? null : id);
	let pickedYear = $state<string | null>(null);
	// falls back to the most recent year whenever the pick is unset or no longer in the list (first
	// load, or the underlying data reshuffled) - most recent first reads as "closest to now"
	const activeTerm = $derived(
		yearTabs.find((t) => yearKey(t) === pickedYear) ?? yearTabs[0] ?? null
	);
	const activeShown = $derived(
		activeTerm
			? activeTerm.courses.filter((c) => Object.values(c.grades).some((v) => v != null))
			: []
	);

	// the tab bar stays, but switching years used to just hard-snap the card to its new height,
	// which read as broken when one year has three classes and another has a dozen - measure
	// before/after and animate the gap instead, so a size change reads as a deliberate resize
	let histWrap = $state<HTMLDivElement | null>(null);
	function pickYear(key: string) {
		if (key === pickedYear) return;
		const fromH = histWrap?.getBoundingClientRect().height;
		pickedYear = key;
		if (fromH == null || !histWrap) return;
		const wrap = histWrap;
		tick().then(() => {
			const toH = wrap.getBoundingClientRect().height;
			if (Math.abs(toH - fromH) < 1) return;
			wrap.animate([{ height: `${fromH}px` }, { height: `${toH}px` }], {
				duration: ms(260),
				easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)'
			});
		});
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

	const tiles = $derived<
		Array<{ label: string; big: number | null; note: string; small: number | null; hint: string }>
	>([
		{
			label: 'Ranked',
			big: report.ranked.finished,
			note: 'With current semester',
			small: report.ranked.withCurrent,
			hint: 'Finished semesters only, core classes'
		},
		{
			label: 'Cumulative',
			big: report.cumulative.withCurrent,
			note: 'Finished semesters only',
			small: report.cumulative.finished,
			hint: 'Including the semester in progress'
		},
		{
			label: 'Unweighted',
			big: report.unweighted.withCurrent,
			note: 'Finished semesters only',
			small: report.unweighted.finished,
			hint: 'Including the semester in progress, no AP/honors bonus'
		}
	]);
</script>

<svelte:head><title>GPA · Skylight</title></svelte:head>

<h1>GPA</h1>
<p class="muted sub desktop-only">
	Every semester counts half a credit. Includes any what-if edits you've made, so you can see what a
	grade would do to your GPA.
</p>

<div class="tiles stagger">
	{#each tiles as t (t.label)}
		<div class="card tile" title={t.hint}>
			<strong class="num"><CountUp value={t.big} decimals={2} /></strong>
			<span class="label">{t.label}</span>
			<span class="companion num">{t.note}: {fmt(t.small)}</span>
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
							<span class="info" bind:this={infoWrap}>
								<button
									class="infobtn"
									type="button"
									aria-expanded={infoOpen}
									aria-label="What counts toward GPA and rank"
									onclick={() => (infoOpen = !infoOpen)}><Icon name="info" size={15} /></button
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
					<tr>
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

<div class="desktop-only">
{#if yearTabs.length}
	<h2 class="sect">Academic history</h2>
	<nav class="tabs" aria-label="School year">
		{#each yearTabs as t (yearKey(t))}
			<button
				type="button"
				class="tab"
				class:on={activeTerm === t}
				aria-current={activeTerm === t ? 'page' : undefined}
				onclick={() => pickYear(yearKey(t))}>{t.schoolYear}</button
			>
		{/each}
	</nav>
	{#if activeTerm}
		<div class="histwrap" bind:this={histWrap}>
			{#key yearKey(activeTerm)}
				<div class="card" in:fade={{ duration: ms(160), easing: cubicOut }}>
					<header>
						<h2>{activeTerm.schoolYear}</h2>
						<span class="muted">{activeTerm.school}</span>
					</header>
					<table>
						<thead
							><tr
								><th>Course</th><th>Length</th><th class="r">S1</th><th class="r">S2</th><th
									class="r">Final</th
								></tr
							></thead
						>
						<tbody>
							{#each activeShown as c, i (c.name + i)}
								<tr>
									<td>{prettyCourse(c.name)}</td><td class="muted">{c.length}</td>
									<td class="r num" style:color={gradeColor(c.grades.S1)}>{g(c.grades.S1)}</td>
									<td class="r num" style:color={gradeColor(c.grades.S2)}>{g(c.grades.S2)}</td>
									<td class="r num" style:color={gradeColor(c.grades.FIN)}>{g(c.grades.FIN)}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/key}
		</div>
	{/if}
{:else if snap && !history}
	<p class="faint small">
		Academic history couldn't be read on the last sync, so prior years aren't included.
	</p>
{/if}
</div>

<!-- phone-only: year, then fall/spring, then courses - the desktop "this year" table and the
     prior-years tab bar above cover the same data but don't fit the same way on a phone -->
<div class="acc mobile-only">
	{#each accYears as y (y.id)}
		<div class="card">
			<button type="button" class="yrow" onclick={() => toggleYear(y.id)} aria-expanded={openYearId === y.id}>
				<span class="ylabel">
					<strong>{y.label}</strong>
					{#if y.current}<span class="inprog">In progress</span>{/if}
				</span>
				<span class="num ygpa">{fmt(y.gpa)}</span>
				<span class="chev" class:open={openYearId === y.id}><Icon name="arrow" size={15} /></span>
			</button>
			{#if openYearId === y.id}
				<div class="sems" transition:fade={{ duration: ms(140) }}>
					{#each y.semesters as s (s.id)}
						<div class="semcard">
							<button type="button" class="srow" onclick={() => toggleSem(s.id)} aria-expanded={openSemId === s.id}>
								<span class="ylabel">
									<span>{s.label}</span>
									{#if s.current}<span class="inprog">In progress</span>{/if}
								</span>
								<span class="num">{fmt(s.gpa)}</span>
								<span class="chev" class:open={openSemId === s.id}><Icon name="arrow" size={13} /></span>
							</button>
							{#if openSemId === s.id}
								<div class="courses" transition:fade={{ duration: ms(140) }}>
									<div class="chead">
										<span>Course</span><span class="c">Rk</span><span class="r">Grade</span><span class="r">Pts</span>
									</div>
									{#each s.courses as c (c.name)}
										<div class="crow">
											<span class="cname">
												{prettyCourse(c.name)}
												{#if c.level !== 'Regular'}<em class="levelchip">{c.level}</em>{/if}
											</span>
											<span class="c">{c.rank ? '✓' : '–'}</span>
											<span class="r num faint">{fmtPct(c.percent)}</span>
											<span class="r num" style:color={gradeColor(c.percent)}>{c.weighted}</span>
										</div>
									{/each}
								</div>
							{/if}
						</div>
					{/each}
				</div>
			{/if}
		</div>
	{/each}
</div>

<style>
	.sub {
		margin: 4px 0 16px;
		font-size: 0.85rem;
		max-width: 70ch;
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
	.tabs {
		display: flex;
		gap: 4px;
		border-bottom: 1px solid var(--border);
		overflow-x: auto;
		margin-bottom: 16px;
	}
	.tab {
		padding: 8px 14px;
		color: var(--text-2);
		background: none;
		border: 0;
		border-bottom: 2px solid transparent;
		margin-bottom: -1px;
		white-space: nowrap;
		cursor: pointer;
		font: inherit;
	}
	.tab:hover {
		color: var(--text);
	}
	.tab.on {
		color: var(--text);
		border-bottom-color: var(--accent);
	}
	/* clips during the WAAPI height animation in pickYear() - without this the card's real height
	   would show through mid-transition instead of the interpolated one */
	.histwrap {
		overflow: hidden;
	}
	header {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		margin-bottom: 8px;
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
		.tiles {
			grid-template-columns: repeat(3, 1fr);
			gap: 10px;
		}
		.tile {
			min-height: 0;
			padding: 18px 10px 16px;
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

	/* no display here: .acc carries .mobile-only too, which already sets display for both widths -
	   redeclaring it at equal specificity would win the cascade by source order and defeat the toggle */
	.acc {
		flex-direction: column;
		gap: 10px;
		margin-top: 16px;
	}
	.yrow,
	.srow {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		padding: 15px 14px;
		background: none;
		border: 0;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.srow {
		padding: 11px 13px;
	}
	.ylabel {
		flex: 1 1 auto;
		min-width: 0;
		display: flex;
		align-items: baseline;
		gap: 8px;
	}
	.ylabel strong {
		font-weight: 700;
	}
	.inprog {
		font-size: 0.7rem;
		font-weight: 600;
		color: var(--warn);
	}
	.ygpa {
		font-weight: 800;
	}
	.chev {
		display: flex;
		color: var(--text-3);
		transition: transform 0.2s ease;
	}
	.chev.open {
		transform: rotate(90deg);
	}
	.sems {
		padding: 0 10px 12px;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.semcard {
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: 11px;
		overflow: hidden;
	}
	.courses {
		padding: 0 13px 13px;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.chead {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 24px 52px 44px;
		gap: 8px;
		padding: 0 10px 4px;
		font-size: 0.68rem;
		color: var(--text-3);
	}
	.crow {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 24px 52px 44px;
		align-items: center;
		gap: 8px;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 10px;
		padding: 8px 10px;
	}
	.cname {
		min-width: 0;
		font-size: 0.85rem;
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
</style>
