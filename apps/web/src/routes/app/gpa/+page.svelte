<script lang="ts">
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
					percent: courseGrade(c, sem, app.whatIf[c.id]),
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

	let openYearId = $state<string | null>(null);
	let accInited = false;
	$effect(() => {
		if (accInited || !accYears.length) return;
		accInited = true;
		openYearId = accYears[0]!.id;
	});
	const toggleYear = (id: string) => (openYearId = openYearId === id ? null : id);

	// a real height expand/collapse instead of a plain fade - scrollHeight is measured at the
	// node's natural size, which svelte gives us before the first frame on the way in and before
	// removal on the way out, so both directions animate to/from the same real height
	function collapse(node: HTMLElement, { duration = 240 }: { duration?: number } = {}) {
		const height = node.scrollHeight;
		return {
			duration: ms(duration),
			easing: cubicOut,
			css: (t: number) => `height: ${(t * height).toFixed(1)}px; overflow: hidden;`
		};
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

	// phone-only: a fade cue above the fixed bottom nav, same idea as the course popup's own
	// "more below" cue - gated on actual scroll position (not just whether the page CAN scroll),
	// since checking only scrollHeight > clientHeight was exactly the bug that left that other cue
	// stuck on even once already scrolled to the end
	let pageOverflowing = $state(false);
	$effect(() => {
		if (typeof window === 'undefined') return;
		const check = () => {
			const doc = document.documentElement;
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

<div class="gpahead">
	<div>
		<h1>GPA</h1>
		<p class="muted sub desktop-only">
			Every semester counts half a credit. Includes any what-if edits you've made, so you can see what a
			grade would do to your GPA.
		</p>
	</div>
	<p class="muted faint small subnote">The smaller number counts finished semesters only.</p>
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

<p class="faint small disclaimer">
	These figures are calculated from your Skyward grades using your district's GPA formula. Skylight
	carries no liability if one is ever wrong, but they have been consistently and independently
	accurate.
</p>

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

<!-- shared between the desktop history and the phone list: year card, then fall and spring
     blocks, then courses. desktop never repeats "this year", the table above already covers it -->
{#snippet yearAccordion(years: AccYear[])}
	{#each years as y (y.id)}
		<div class="card yr">
			<button type="button" class="yrow" onclick={() => toggleYear(y.id)} aria-expanded={openYearId === y.id}>
				<span class="ytitle">
					<strong>{y.label}</strong>
					<span class="ysub faint">
						{#if y.current}In progress{:else if y.school}{y.school}{/if}
					</span>
				</span>
				<span class="ygpa"><span class="num">{fmt(y.gpa)}</span><span class="faint">GPA</span></span>
				<span class="chev" class:open={openYearId === y.id}><Icon name="arrow" size={15} /></span>
			</button>
			{#if openYearId === y.id}
				<div class="sems" transition:collapse>
					{#each y.semesters as s (s.id)}
						<section class="sem" aria-label="{s.label} {y.label}">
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
			{/if}
		</div>
	{/each}
{/snippet}

<div class="desktop-only">
	{#if priorAccYears.length}
		<h2 class="sect">Academic history</h2>
		<div class="acc" class:incog={app.incognito}>
			{@render yearAccordion(priorAccYears)}
		</div>
	{:else if snap && !history}
		<p class="faint small">
			Academic history couldn't be read on the last sync, so prior years aren't included.
		</p>
	{/if}
</div>

<!-- phone-only: this year folds into the same accordion instead of getting its own card, since
     there's no room for both that and a separate "this year" table -->
<div class="mobile-only">
	<div class="acc" class:incog={app.incognito}>
		{@render yearAccordion(accYears)}
	</div>
</div>

<!-- phone-only: fades the page's own content into the background right above the fixed bottom
     nav instead of letting it cut off hard against the nav's own edge - fixed, not sticky, since
     the nav itself is fixed and the whole page scrolls under it on a phone, not some inner
     scrollport. pageOverflowing already accounts for scroll position, not just content size -
     see the $effect above for why that distinction matters -->
{#if pageOverflowing}
	<div class="navfade mobile-only" aria-hidden="true"></div>
{/if}

<style>
	.sub {
		margin: 4px 0 16px;
		font-size: 0.85rem;
		max-width: 70ch;
	}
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
		margin: -8px 0 0;
	}
	.subnote {
		margin: 0 0 16px;
		padding: 6px 12px;
		text-align: right;
		flex: none;
		min-width: 32ch;
	}
	.disclaimer {
		margin: 0 0 16px;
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
			padding: 0;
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

	/* the mobile-only/desktop-only wrapper div around this handles visibility, not this class - so
	   unlike a couple of other phone-only lists in this app, giving this its own unconditional
	   display is safe here: there's no competing display on the same element */
	.acc {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-items: start;
		gap: 10px;
		margin-top: 16px;
	}
	.yrow {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		padding: 16px 16px;
		background: none;
		border: 0;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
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
	.chev {
		display: flex;
		color: var(--text-3);
		transition: transform 0.2s ease;
	}
	.chev.open {
		transform: rotate(90deg);
	}
	.sems {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
		gap: 12px;
		padding: 0 16px 16px;
	}
	.sem {
		min-width: 0;
		padding: 12px 12px 8px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: 12px;
	}
	.shead {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		margin-bottom: 8px;
		font-size: 0.8rem;
		font-weight: 700;
		color: var(--text-2);
	}
	.sgpa {
		font-size: 0.95rem;
		color: var(--text);
	}
	.inprog {
		margin-left: 8px;
		font-style: normal;
		font-size: 0.7rem;
		font-weight: 600;
		color: var(--warn);
	}
	.chead,
	.crow {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 22px 48px 40px;
		align-items: center;
		gap: 8px;
	}
	.chead {
		padding: 0 0 4px;
		font-size: 0.68rem;
		color: var(--text-3);
		border-bottom: 1px solid var(--border);
	}
	.crow {
		padding: 8px 0;
		font-size: 0.85rem;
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

	/* incognito: the three headline tiles blur their own numbers as a unit (the label stays legible),
	   and in the history accordion each year's GPA, each semester's GPA and each course row blur and
	   reveal on their own hover/focus, same granularity as the course popup's major/minor groups */
	.tile.incog .tyline,
	.tile.incog strong,
	.tile.incog .companion {
		filter: blur(6px);
		transition: filter 0.2s ease;
	}
	.tile.incog:hover .tyline,
	.tile.incog:hover strong,
	.tile.incog:hover .companion,
	.tile.incog:focus-within .tyline,
	.tile.incog:focus-within strong,
	.tile.incog:focus-within .companion {
		filter: none;
	}
	tr.incog .num {
		filter: blur(6px);
		transition: filter 0.2s ease;
	}
	tr.incog:hover .num,
	tr.incog:focus-within .num {
		filter: none;
	}
	.acc.incog .ygpa .num,
	.acc.incog .sgpa,
	.acc.incog .crow .num {
		filter: blur(6px);
		transition: filter 0.2s ease;
	}
	.acc.incog .yr:hover .ygpa .num,
	.acc.incog .yr:focus-within .ygpa .num,
	.acc.incog .sem:hover .sgpa,
	.acc.incog .sem:focus-within .sgpa,
	.acc.incog .crow:hover .num,
	.acc.incog .crow:focus-within .num {
		filter: none;
	}
	@media (prefers-reduced-motion: reduce) {
		.tile.incog .tyline,
		.tile.incog strong,
		.tile.incog .companion,
		tr.incog .num,
		.acc.incog .ygpa .num,
		.acc.incog .sgpa,
		.acc.incog .crow .num {
			transition: none;
		}
	}

	/* fixed (not sticky) since the nav itself is fixed and the whole page scrolls under it here,
	   not some inner scrollport - sits right where the nav's own 84px reserved space starts, see
	   .shell in +layout.svelte. no display here: .navfade carries .mobile-only too, which already
	   sets display for both widths - redeclaring it would defeat the toggle, same reasoning as .acc */
	.navfade {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 84px;
		height: 36px;
		background: linear-gradient(to bottom, transparent, var(--bg));
		pointer-events: none;
		z-index: 15;
	}
	/* .mobile-only's own switch is at 700px (matching this page's other breakpoints), slightly
	   narrower than the nav's own 760px switch to a fixed bottom bar - erring toward not showing
	   the fade a little late (701-760px) rather than showing it before the nav is actually there */
	@media (min-width: 701px) {
		.navfade {
			display: none;
		}
	}
</style>
