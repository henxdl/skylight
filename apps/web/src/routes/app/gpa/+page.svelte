<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { MediaQuery } from 'svelte/reactivity';
	import { flip } from 'svelte/animate';
	import { fade, fly, slide } from 'svelte/transition';
	import AddedClasses from '$lib/components/AddedClasses.svelte';
	import CountUp from '$lib/components/CountUp.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Incog from '$lib/components/Incog.svelte';
	import OverallWhatIf from '$lib/components/OverallWhatIf.svelte';
	import PctInput from '$lib/components/PctInput.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import Toggle from '$lib/components/Toggle.svelte';
	import { gradeColor } from '$lib/color';
	import { decoyPct } from '$lib/decoy';
	import { layer } from '$lib/layers';
	import { ms } from '$lib/motion';
	import { isPeek } from '$lib/peek';
	import { scrollCues } from '$lib/scrollCues.svelte';
	import { app } from '$lib/state.svelte';
	import { addedGpaCourses, courseGrade, currentSemester, extraCourse, fmtPct, isoToday, prettyCourse, skywardCourses } from '$lib/derive';
	import { DEFAULT_GPAS } from '$lib/defaultGpa';
	import {
		basePoints,
		computeGpaReport,
		countsInGpa,
		headline,
		priorGpaCourses,
		roundGpa,
		schoolYearOf,
		semesterFinished,
		weightedPoints,
		type GpaCourse,
		type GpaRules
	} from '@skylight/core';

	// gpa policy is configured in @skylight/core, which system applies follows the student's graduating class
	const CFG = $derived(app.gpaCfg);
	const post2030 = $derived(app.classYear != null && app.classYear >= 2030);
	let sysN = $state(0);
	let lastSys: boolean | undefined;
	$effect(() => {
		const v = post2030;
		if (lastSys !== undefined && v !== lastSys) sysN++;
		lastSys = v;
	});
	const RULE_PICKS: ReadonlyArray<readonly [GpaRules, string]> = [
		['auto', 'Automatic'],
		['pre-2030', 'Pre-2030'],
		['post-2030', 'Post-2030']
	];
	const snap = $derived(app.snapshot);
	const history = $derived(snap?.academicHistory ?? null);
	const today = isoToday();
	const schoolYear = schoolYearOf(today);

	type Row = GpaCourse & { id: string; sem: 'S1' | 'S2'; wi: 'what-if' | 'added' | null; mine: string | null };

	const rowsOf = (wi: boolean): Row[] => {
		const extras = wi ? app.extra.map(extraCourse) : [];
		const added = new Set(extras.map((c) => c.id));
		const mine = addedGpaCourses(app.added, snap ? currentSemester(snap) : 'S1').map(({ label, ...r }): Row => ({ ...r, wi: null, mine: label }));
		return [...skywardCourses(snap?.courses ?? [], app.added), ...extras].flatMap((c) =>
			(['S1', 'S2'] as const)
				.map((sem): Row => {
					const real = courseGrade(c, sem, undefined);
					const percent = wi ? courseGrade(c, sem, app.whatIf[c.id], app.overall[c.id]) : real;
					return {
						id: c.id,
						name: c.name,
						sem,
						percent,
						credit: 0.5,
						finished: semesterFinished(c, sem, today),
						wi: added.has(c.id) ? 'added' : percent !== real ? 'what-if' : null,
						mine: null
					};
				})
				.filter((x) => x.percent != null)
		).concat(mine);
	};
	const current = $derived(rowsOf(true));
	const curWi = $derived(current.some((r) => r.wi));
	const hiddenN = $derived(app.hiddenCourses.length);
	// what-if grades typed into the year popups, memory only so leaving the page drops them
	// key is year id + period + course name, the course name is what mergeSections() merges on
	const wiKey = (yid: string, p: string, name: string) => `${yid}\u0000${p}\u0000${name}`;
	// grades only turn into fields while this is on, turning it off drops the edits
	let wiOn = $state(false);
	let hwi = $state<Record<string, number>>({});
	const hasHwi = $derived(Object.keys(hwi).length > 0);
	function setHwi(key: string, v: number | null, base: number) {
		if (v == null || v === base) delete hwi[key];
		else hwi[key] = v;
		undoHwi = null;
	}
	// history with the typed grades laid over it, so priorGpaCourses() and computeGpaReport() do the math
	const wiHistory = $derived.by(() => {
		if (!history || !hasHwi) return history;
		return {
			...history,
			terms: history.terms.map((t) => ({
				...t,
				courses: t.courses.map((c) => {
					const grades = { ...c.grades };
					for (const p of ['S1', 'S2'] as const) {
						const v = hwi[wiKey(yearKey(t), p, c.name)];
						if (grades[p] != null && v != null) grades[p] = v;
					}
					return { ...c, grades };
				})
			}))
		};
	});
	const prior = $derived<GpaCourse[]>(wiHistory ? priorGpaCourses(wiHistory, schoolYear) : []);
	const report = $derived(computeGpaReport(current, prior, CFG));
	const realPrior = $derived<GpaCourse[]>(history ? priorGpaCourses(history, schoolYear) : []);
	const realReport = $derived(computeGpaReport(rowsOf(false), realPrior, CFG));
	// this year alone, same math with an empty prior list
	const thisYearReport = $derived(computeGpaReport(current, [], CFG));

	const fmt = (n: number | null) => (n == null ? '–' : roundGpa(n).toFixed(2));
	const g2 = (n: number | null) => (n == null ? null : roundGpa(n));
	const counted = $derived(current.filter((c) => countsInGpa(c, CFG)));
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
		id: string;
		name: string;
		mine: string | null;
		level: string;
		rank: boolean;
		counted: boolean;
		percent: number;
		pts: number | null;
		key: string | null; // set on rows whose grade can be edited
		base: number; // the real grade, what reset goes back to
		edited: boolean;
	}
	interface AccSem {
		id: string;
		label: string;
		current: boolean;
		gpa: number | null;
		dgpa: number | null;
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
	type Entry = { name: string; percent: number; id?: string; mine?: string | null; school?: string; schoolYear?: string; key?: string; base?: number };
	// the year and semester figures follow the GPA picked as the default in settings
	const gpaKind = $derived(app.defaultGpa);
	const gpaKindLabel = $derived(DEFAULT_GPAS.find((g) => g.id === gpaKind)?.label ?? 'Cumulative');
	const inPool = (c: Pick<Entry, 'name' | 'school' | 'schoolYear'>) => countsInGpa(c, CFG) && (gpaKind !== 'ranked' || CFG.countsForRank(c.name));
	const kindPts = (name: string, pct: number) => (gpaKind === 'unweighted' ? basePoints(pct, CFG) : weightedPoints(name, pct, CFG));
	function semGpa(courses: readonly Entry[]): number | null {
		const vals = courses.filter(inPool).map((c) => kindPts(c.name, c.percent));
		return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
	}
	const toAccCourse = (e: Entry): AccCourse => ({
		id: e.id ?? e.name,
		name: e.name,
		mine: e.mine ?? null,
		level: levelLabel(e.name),
		rank: CFG.countsForRank(e.name),
		counted: countsInGpa(e, CFG),
		percent: e.percent,
		pts: inPool(e) ? kindPts(e.name, e.percent) : null,
		key: e.key ?? null,
		base: e.base ?? e.percent,
		edited: e.key != null && e.key in hwi
	});

	// decoy figures come from the seeds alone, so a what-if edit can't move them
	const decoyOn = $derived(app.decoys !== false);
	const dseed = (yid: string, sid: string, name: string) => `gpa|${yid}|${sid}|${name}`;
	const decoySem = (yid: string, sid: string, rows: readonly Entry[]) =>
		semGpa(rows.map((e) => ({ ...e, percent: decoyPct(dseed(yid, sid, e.name)) })));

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
				dgpa: decoySem('cur', `cur-${sem}`, rows),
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
				t.courses.filter((c) => c.grades[p] != null).map((c) => {
					const key = wiKey(yearKey(t), p, c.name);
					return { name: c.name, percent: hwi[key] ?? c.grades[p]!, school: t.school, schoolYear: t.schoolYear, key, base: c.grades[p]! };
				});
			const s1 = of('S1');
			const s2 = of('S2');
			const id = yearKey(t);
			const sems: AccSem[] = [];
			if (s1.length) sems.push({ id: `${id}-S1`, label: 'Fall', current: false, gpa: semGpa(s1), dgpa: decoySem(id, `${id}-S1`, s1), courses: s1.map(toAccCourse) });
			if (s2.length) sems.push({ id: `${id}-S2`, label: 'Spring', current: false, gpa: semGpa(s2), dgpa: decoySem(id, `${id}-S2`, s2), courses: s2.map(toAccCourse) });
			return { id, label: t.schoolYear, school: t.school, current: false, gpa: semGpa([...s1, ...s2]), semesters: sems };
		})
	);
	const accYears = $derived<AccYear[]>(currentYear ? [currentYear, ...priorAccYears] : priorAccYears);

	// a year row opens its breakdown in a popup, same open/close/focus pattern as the admin "view all" popups
	// by id, so the open popup follows what-if edits instead of holding a stale copy
	let historyId = $state<string | null>(null);
	const historyYear = $derived(accYears.find((y) => y.id === historyId) ?? null);
	let historyPanel = $state<HTMLDivElement | null>(null);
	let historyOpener: HTMLElement | null = null;
	function openYear(y: AccYear, e: MouseEvent) {
		historyOpener = e.currentTarget as HTMLElement;
		historyId = y.id;
		void tick().then(() => historyPanel?.focus());
	}
	function closeYear() {
		historyId = null;
		historyOpener?.focus();
		historyOpener = null;
	}
	$effect(() => {
		if (historyId) return layer(closeYear);
	});

	const phone = new MediaQuery('(max-width: 760px)', false);
	let semOpen = $state<Record<string, boolean>>({});
	const isSemOpen = (id: string, i: number) => !phone.current || (semOpen[id] ?? i === 0);
	let histScroller = $state<HTMLDivElement | null>(null);
	const histCues = scrollCues(() => histScroller);
	// a slide ending is neither a resize nor a mutation, so scrollCues wouldn't recheck
	const recue = () => histScroller?.dispatchEvent(new Event('scroll'));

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
	$effect(() => {
		if (infoOpen) return layer(() => (infoOpen = false));
	});

	const UNDO_MS = 8000;
	let undoHwi = $state<Record<string, number> | null>(null);
	let undoT: ReturnType<typeof setTimeout> | undefined;
	function resetAll() {
		undoHwi = hwi;
		hwi = {};
		clearTimeout(undoT);
		undoT = setTimeout(() => (undoHwi = null), UNDO_MS);
	}
	function undoReset() {
		if (undoHwi) hwi = undoHwi;
		undoHwi = null;
		clearTimeout(undoT);
	}
	onDestroy(() => clearTimeout(undoT));

	// the past classes scroll inside .hscroll while the header and tiles stay put, cues read that element's own scroll
	let scroller = $state<HTMLDivElement | null>(null);
	const cues = scrollCues(() => scroller);

	// a swipe peek mounts this page beside the live one, it mustn't lock the document
	const peek = isPeek();

	// the page itself never scrolls: lock the document while the fixed-height layout fits, and send wheel, touch and keys from anywhere
	// outside the scroller into it, so the header and tiles can't be scrolled away
	$effect(() => {
		if (peek || app.hideGpa) return;
		const root = document.documentElement;
		const prev = root.style.overflow;
		let locked = false;
		let lastY: number | null = null;
		// below the layout's 420px floor the page has to scroll
		const fits = () => window.innerHeight >= (window.innerWidth <= 760 ? 552 : 498);
		const sync = () => {
			locked = fits();
			root.style.overflow = locked ? 'hidden' : prev;
		};
		// true when the pointer is over something that should keep its own scrolling (the year popup, an inner scroller, a field)
		const own = (t: EventTarget | null): boolean => {
			let n = t instanceof Element ? t : null;
			if (!n || !scroller) return true;
			if (scroller.contains(n) || historyYear) return true;
			if (n.closest('[role=dialog], .popup-surface, input, textarea, select')) return true;
			for (; n && n !== document.body; n = n.parentElement) {
				const oy = getComputedStyle(n).overflowY;
				if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight + 1) return true;
			}
			return false;
		};
		const onWheel = (e: WheelEvent) => {
			if (!locked || !scroller || e.ctrlKey || e.defaultPrevented || own(e.target)) return;
			if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
			scroller.scrollTop += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * scroller.clientHeight : e.deltaY;
			e.preventDefault();
		};
		const onStart = (e: TouchEvent) => {
			const t = e.touches[0];
			lastY = null;
			if (!locked || !t || e.touches.length !== 1 || own(e.target)) return;
			lastY = t.clientY;
		};
		const onMove = (e: TouchEvent) => {
			const t = e.touches[0];
			if (lastY === null || !t || !scroller) return;
			scroller.scrollTop += lastY - t.clientY;
			lastY = t.clientY;
			if (e.cancelable) e.preventDefault();
		};
		const onEnd = () => {
			lastY = null;
		};
		const onKey = (e: KeyboardEvent) => {
			if (!locked || !scroller || historyYear || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
			// only with nothing focused, a focused button or field keeps its own keys
			if (e.target !== document.body && e.target !== root) return;
			const h = scroller.clientHeight;
			const d =
				e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey) ? h * 0.9
				: e.key === 'PageUp' || (e.key === ' ' && e.shiftKey) ? -h * 0.9
				: e.key === 'ArrowDown' ? 48
				: e.key === 'ArrowUp' ? -48
				: e.key === 'Home' ? -scroller.scrollTop
				: e.key === 'End' ? scroller.scrollHeight
				: 0;
			if (!d) return;
			scroller.scrollTop += d;
			e.preventDefault();
		};
		sync();
		window.addEventListener('resize', sync);
		window.addEventListener('wheel', onWheel, { passive: false });
		window.addEventListener('touchstart', onStart, { passive: true });
		window.addEventListener('touchmove', onMove, { passive: false });
		window.addEventListener('touchend', onEnd);
		window.addEventListener('touchcancel', onEnd);
		window.addEventListener('keydown', onKey);
		return () => {
			window.removeEventListener('resize', sync);
			window.removeEventListener('wheel', onWheel);
			window.removeEventListener('touchstart', onStart);
			window.removeEventListener('touchmove', onMove);
			window.removeEventListener('touchend', onEnd);
			window.removeEventListener('touchcancel', onEnd);
			window.removeEventListener('keydown', onKey);
			root.style.overflow = prev;
		};
	});

	// change against the real gpa, null when no what-if is moving it
	function delta(now: number | null, real: number | null): number | null {
		if (now == null || real == null || Math.abs(now - real) < 0.005) return null;
		return now - real;
	}
	function grow(node: Element) {
		const h = (node as HTMLElement).offsetHeight + 4;
		return { duration: ms(260), easing: cubicOut, css: (t: number, u: number) => `opacity: ${t}; margin-bottom: ${-u * h}px` };
	}

	const tiles = $derived<
		Array<{
			label: string;
			thisYear: number | null;
			big: number | null;
			delta: number | null;
			small: number | null;
			hint: string;
		}>
	>([
		{
			label: 'Ranked',
			thisYear: headline(thisYearReport.ranked),
			big: headline(report.ranked),
			delta: delta(headline(report.ranked), headline(realReport.ranked)),
			small: report.ranked.finished,
			hint: 'Core classes, including the semester in progress'
		},
		{
			label: 'Cumulative',
			thisYear: headline(thisYearReport.cumulative),
			big: headline(report.cumulative),
			delta: delta(headline(report.cumulative), headline(realReport.cumulative)),
			small: report.cumulative.finished,
			hint: 'Including the semester in progress'
		},
		{
			label: 'Unweighted',
			thisYear: headline(thisYearReport.unweighted),
			big: headline(report.unweighted),
			delta: delta(headline(report.unweighted), headline(realReport.unweighted)),
			small: report.unweighted.finished,
			hint: 'Including the semester in progress, no AP/honors bonus'
		}
	]);
</script>

<svelte:head><title>GPA · Skylight</title></svelte:head>

{#if app.hideGpa}
	<div class="card hidecard">
		<p>Your GPA is hidden.</p>
		<button class="btn" type="button" onclick={() => app.toggleHideGpa(false)}>Show it</button>
	</div>
	<AddedClasses />
{:else}
<div class="gpapage">
<div class="gpahead">
	<div>
		<h1 class="gpatitle">
			GPA
			<span class="sysbadge" class:post={post2030}>{#key post2030}<span class="systxt" in:fly={{ y: post2030 ? 10 : -10, duration: ms(320), easing: cubicOut }}>{post2030 ? 'Post-2030' : 'Pre-2030'}</span>{/key}</span>
			<span class="info" bind:this={infoWrap}>
				<button
					class="infobtn"
					type="button"
					aria-expanded={infoOpen}
					aria-controls="gpa-rules"
					aria-label="What counts toward GPA and rank"
					onclick={() => (infoOpen = !infoOpen)}><Icon name="info" size={16} /></button
				>
				{#if infoOpen}
					<span
						id="gpa-rules"
						class="infopop notepop popup-surface"
						role="note"
						in:fly={{ y: 6, duration: ms(160), easing: cubicOut }}
						out:fade={{ duration: ms(100) }}
					>
						<!-- both texts share one cell so the popup keeps the longer one's size when the system flips -->
						<span class="rulestack">
							<span class="ruletxt" class:off={!post2030} aria-hidden={!post2030}>
							Since you are in the class of 2030 or later, CBEs taken from August 2026 on, eSchools,
							online, language and elective initial credit classes are counted. Advisory and aide
							classes are not. From middle school, only Algebra 1, Geometry and those CBEs count. The ranked GPA averages your best 8 semesters of each core subject.
							</span>
							<span class="ruletxt" class:off={post2030} aria-hidden={post2030}>
							Since you are in the class of 2029 or earlier, CBE/eSchools, online and elective initial credit
							classes are not counted, along with advisory and non-high school credit middle school
							classes. Core classes factor into the ranked GPA.
							</span>
						</span>
						<span class="rulehead">Wrong system? Pick yours.</span>
						<span class="rulepick" role="radiogroup" aria-label="GPA system">
							{#each RULE_PICKS as [r, lab] (r)}
								<button type="button" role="radio" aria-checked={app.gpaRules === r} onclick={() => app.setGpaRules(r)}>{lab}</button>
							{/each}
						</span>
					</span>
				{/if}
			</span>
			<OverallWhatIf />
		</h1>
	</div>
	{#if hiddenN}
		<p class="muted faint small subnote">
			{hiddenN} removed {hiddenN === 1 ? 'class is' : 'classes are'} left out. <a class="restore" href="/app/settings?s=hidden">Restore</a>
		</p>
	{/if}
</div>

<div class="tiles stagger" class:dcon={decoyOn}>
	{#each tiles as t (t.label)}
		<div class="card tile" class:incog={app.incognito} title={t.hint}>
			{#key sysN}{#if sysN}<i class="sysfl" aria-hidden="true"></i>{/if}{/key}
			<span class="tyline faint num">This year <b><CountUp value={g2(t.thisYear)} decimals={2} /></b>{#if curWi}<em class="wimark">what-if</em>{/if}</span>
			<strong class="num"><CountUp value={g2(t.big)} decimals={2} /></strong>
			<span class="label">{t.label}</span>
			{#if t.delta != null}<span class="delta num" class:up={t.delta > 0} title="Change from your real GPA" transition:grow>{t.delta > 0 ? '+' : ''}<CountUp value={t.delta} decimals={2} /></span>{/if}
			<span class="companion num" title="Finished semesters only">Finished only <b><CountUp value={g2(t.small)} decimals={2} /></b></span>
		</div>
	{/each}
</div>

<div class="bodywrap">
<i class="fade top pgfade" class:on={cues.past} aria-hidden="true"></i>
<div class="hscroll edges" class:fdt={cues.past} class:fdb={cues.more} bind:this={scroller}>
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
					><th class="r">Weighted</th><th class="c">Rank</th></tr
				>
			</thead>
			<tbody>
				{#each counted as c, i (c.id + c.sem)}
					<!-- a course's second semester sits under the first, so its name, level and rank aren't repeated -->
					{@const first = counted[i - 1]?.id !== c.id}
					<tr data-ig class:incog={app.incognito} class:cont={!first} animate:flip={{ duration: ms(320), easing: cubicOut }} in:fade={{ duration: ms(260), delay: ms(120) }} out:fade={{ duration: ms(140) }}>
						<td>{#if first}{c.mine ?? prettyCourse(c.name)}{#if c.mine != null}<em class="tag">added by you</em>{/if}{/if}</td>
						<td class="muted">{first ? levelLabel(c.name) : ''}</td>
						<td class="muted"
							>{c.sem === 'S1' ? 'Sem 1' : 'Sem 2'}{#if c.finished === false}<em class="tag">in progress</em>{/if}{#if c.wi}<em class="tag">{c.wi}</em>{/if}</td
						>
						<td class="r num gcell" style:color={gradeColor(c.percent)}><Incog seed="gpa|{c.name}|{c.sem}" has={c.percent != null}>{fmtPct(c.percent)}</Incog></td>
						<td class="r num">{fmt(basePoints(c.percent!, CFG))}</td>
						<td class="r num">{fmt(weightedPoints(c.name, c.percent!, CFG))}</td>
						<td class="c">{first && CFG.countsForRank(c.name) ? '✓' : ''}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
</div>

{#snippet wibar()}
	{#if hasHwi}
		<div class="wibar" transition:slide={{ duration: ms(220) }}>
			<span class="faint small">History what-if is on, GPA figures include your edits.</span>
			<button class="btn" type="button" onclick={resetAll}>Reset all</button>
		</div>
	{:else if undoHwi}
		<div class="wibar" transition:slide={{ duration: ms(220) }}>
			<span class="faint small" role="status">History what-ifs cleared.</span>
			<button class="btn" type="button" onclick={undoReset}>Undo</button>
		</div>
	{/if}
{/snippet}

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
			<span class="ygpa"><span class="num">{fmt(y.gpa)}</span><span class="faint">{gpaKindLabel}</span></span>
			<span class="chev"><Icon name="arrow" size={15} /></span>
		</button>
	{/each}
{/snippet}

<div class="histrow">
<div class="desktop-only histbox">
	{#if priorAccYears.length}
		<h2 class="sect">Academic history</h2>
		{@render wibar()}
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
	{@render wibar()}
	<div class="acc" class:incog={app.incognito}>
		{@render yearList(accYears)}
	</div>
</div>

<div class="addcol"><AddedClasses /></div>
</div>

</div>
<i class="fade bottom pgfade" class:on={cues.more} aria-hidden="true"></i>
</div>
</div>
{/if}

{#snippet fig(v: number | null, d: number | null, col?: string, dcol?: string)}
	<span class="fig" class:has={decoyOn && d != null}>
		<span class="rv" style:color={col}>{fmt(v)}</span>
		{#if decoyOn && d != null}<span class="dc" aria-hidden="true" style:color={dcol}>{d.toFixed(2)}</span>{/if}
	</span>
{/snippet}

{#snippet semHead(s: AccSem)}
	<span>{s.label}{#if s.current}<em class="inprog">In progress</em>{/if}</span>
	<span class="sgpa"><span class="num">{@render fig(s.gpa, s.dgpa)}</span> <span class="faint small">{gpaKindLabel}</span></span>
{/snippet}

{#if historyYear && !app.hideGpa}
	<Sheet bind:panel={historyPanel} onclose={closeYear} labelledby="history-popup-title" fill width="920px" maxh="min(88vh, 820px)" pad="24px 28px" phonePad="4px 16px calc(18px + env(safe-area-inset-bottom, 0px))">
		<div class="phead">
			<div>
				<h2 id="history-popup-title">{historyYear.label}</h2>
				<p class="faint small ysubtitle">
					{#if historyYear.current}In progress{:else if historyYear.school}{historyYear.school}{/if}
				</p>
			</div>
			<div class="pbtns">
					{#if hasHwi}<button class="btn" type="button" transition:fly={{ x: 16, duration: ms(260), easing: cubicOut }} onclick={resetAll}>Reset all</button>{:else if undoHwi}<button class="btn" type="button" transition:fly={{ x: 16, duration: ms(260), easing: cubicOut }} onclick={undoReset}>Undo reset</button>{/if}
				<button class="close" type="button" onclick={closeYear} aria-label="Close"
					><Icon name="x" size={18} /></button
				>
			</div>
		</div>
		{#if historyYear.semesters.some((s) => s.courses.some((c) => c.key))}
			<div class="witog">
				<Toggle
					label="What-if"
					checked={wiOn}
					onchange={(v) => {
						wiOn = v;
						if (!v) hwi = {};
					}}
				>
					Type a grade to see how it would change your GPA. Nothing is saved.
				</Toggle>
			</div>
		{/if}
		<div class="scroll" class:dcon={decoyOn} class:wi={wiOn} class:incog={app.incognito} class:fdt={histCues.past} class:fdb={histCues.more} bind:this={histScroller}>
			{#each historyYear.semesters as s, si (s.id)}
				{@const on = isSemOpen(s.id, si)}
				<section class="sem" class:dd={phone.current} aria-label="{s.label} {historyYear.label}">
					{#if phone.current}
						<button class="shead shbtn" type="button" aria-expanded={on} aria-controls="sem-body-{si}" onclick={() => (semOpen[s.id] = !on)}>
							{@render semHead(s)}
							<span class="schev" class:on><Icon name="back" size={15} /></span>
						</button>
					{:else}
						<header class="shead">{@render semHead(s)}</header>
					{/if}
					{#if on}
						<div class="sbody" id="sem-body-{si}" transition:slide={{ duration: ms(220), easing: cubicOut }} onintroend={recue} onoutroend={recue}>
							<div class="chead">
								<span>Course</span><span class="c"><abbr title="Counts toward rank">Rk</abbr></span><span class="r">Grade</span><span class="r"><abbr title="{gpaKindLabel} points">Pts</abbr></span>
							</div>
					{#each s.courses as c (c.id)}
						{@const ds = dseed(historyYear.id, s.id, c.name)}
						{@const dpct = decoyPct(ds)}
						<div class="crow" data-ig class:incog={app.incognito} class:off={!c.counted} class:edited={c.edited} title={c.counted ? undefined : 'Not counted in GPA'}>
							<span class="cname">
								{c.mine ?? prettyCourse(c.name)}
								{#if c.level !== 'Regular'}<em class="levelchip">{c.level}</em>{/if}
								{#if c.mine != null}<em class="levelchip">added by you</em>{/if}
							</span>
							<span class="c">{c.rank && c.counted ? '✓' : '–'}</span>
								{#if c.key}
									{@const k = c.key}
									<span class="r gedit gcell">
										<span class="pcw" class:on={wiOn}>
											<Incog seed={ds} has={c.percent != null} boxed={wiOn}><PctInput ghost={!wiOn} label="{prettyCourse(c.name)} {s.label}" value={c.percent} onchange={(v) => setHwi(k, v, c.base)} /></Incog>
											<button class="rs" type="button" tabindex={wiOn && c.edited ? 0 : -1} aria-hidden={!wiOn || !c.edited} aria-label="Reset {prettyCourse(c.name)}" title="Reset" onclick={() => setHwi(k, null, c.base)}><Icon name="x" size={12} /></button>
										</span>
									</span>
								{:else}
									<span class="r num faint gcell"><Incog seed={ds} has={c.percent != null}>{fmtPct(c.percent)}</Incog></span>
								{/if}
							<span class="r num">{@render fig(c.pts, c.pts != null ? kindPts(c.name, dpct) : null, c.pts != null ? gradeColor(c.percent) : undefined, gradeColor(dpct))}</span>
						</div>
					{/each}
						</div>
					{/if}
				</section>
			{/each}
		</div>
	</Sheet>
{/if}

<style>
	.hidecard { display: flex; flex-direction: column; align-items: flex-start; gap: 12px; max-width: 420px; }
	.hidecard p { margin: 0; }
	/* fixed-height page like activity and grades, the header and tiles never move and .hscroll below them scrolls on its own */
	.gpapage {
		display: flex;
		flex-direction: column;
		height: max(calc(100dvh - 78px), 420px);
		min-height: 0;
		/* clip, not hidden: hidden makes it a scroll container and the sticky header would stick to it */
		overflow: clip;
	}
	/* frozen if a very short viewport lets the page scroll, top is its resting y (shell + main padding), shadow paints the strip above */
	.gpahead {
		position: sticky;
		top: 22px;
		box-shadow: 0 -22px 0 var(--bg);
		z-index: 5;
		flex: none;
		display: flex;
		justify-content: space-between;
		align-items: flex-end;
		gap: 16px;
		background: var(--bg);
		margin: 0 0 16px;
	}
	.restore { margin-left: 4px; color: var(--text); font-weight: 700; text-decoration: none; text-underline-offset: 3px; }
	@media (hover: hover) { .restore:hover { text-decoration: underline; } }
	.restore:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 3px; }
	.subnote {
		margin: 0;
		/* right padding clears the floating feedback and incognito buttons */
		padding: 6px 52px 6px 12px;
		text-align: right;
		flex: none;
		min-width: 32ch;
	}
	.sysbadge {
		align-self: center;
		padding: 2px 8px;
		border: 1px solid var(--border);
		border-radius: 999px;
		color: var(--text-3);
		font-size: var(--fs-xs);
		font-weight: 600;
		letter-spacing: 0.02em;
	}
	.sysbadge.post { color: var(--accent-text); background: var(--accent); border-color: var(--accent); }
	/* clips the incoming label so it rolls in instead of floating over the title */
	.sysbadge { display: inline-grid; overflow: hidden; transition: background 0.3s ease, color 0.3s ease, border-color 0.3s ease; }
	.systxt { display: block; }
	.rulestack { display: grid; }
	.ruletxt { grid-area: 1 / 1; transition: opacity 0.26s ease; }
	.ruletxt.off { opacity: 0; visibility: hidden; transition: opacity 0.26s ease, visibility 0s 0.26s; }
	:global(:root[data-motion='reduce']) .ruletxt { transition: none; }
	.tile { position: relative; overflow: hidden; }
	.sysfl {
		position: absolute;
		inset: 0;
		pointer-events: none;
		background: linear-gradient(100deg, transparent 30%, color-mix(in srgb, var(--accent) 14%, transparent) 50%, transparent 70%);
		transform: translateX(-100%);
		animation: syssweep 0.7s cubic-bezier(0.3, 0.7, 0.2, 1) both;
	}
	@keyframes syssweep { to { transform: translateX(100%); } }
	:global(:root[data-motion='reduce']) .sysfl { display: none; }
	:global(:root[data-motion='reduce']) .sysbadge { transition: none; }
	.rulehead { display: block; margin-top: 10px; color: var(--text); font-weight: 600; }
	.rulepick { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
	.rulepick button {
		padding: 4px 10px;
		border-radius: 999px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text-2);
		font: inherit;
		font-size: 0.78rem;
		font-weight: 600;
		cursor: pointer;
		transition: color 0.2s ease, border-color 0.2s ease, background-color 0.2s ease;
	}
	.rulepick button[aria-checked='true'] { background: var(--accent); border-color: var(--accent); color: var(--accent-text); }
	@media (hover: hover) { .rulepick button:hover { border-color: var(--text-3); } }
	.rulepick button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
	:global(:root[data-motion='reduce']) .rulepick button { transition: none; }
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
		flex: none;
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
		text-align: center;
	}
	.tile .companion b {
		font-weight: 700;
		color: var(--text-2);
	}
	.wimark {
		margin-left: 6px;
		font-style: normal;
		color: var(--warn);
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
	.info {
		position: relative;
		display: inline-flex;
	}
	.infobtn {
		position: relative;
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
	.infobtn::after {
		content: '';
		position: absolute;
		inset: -12px;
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
	@media (max-width: 760px) {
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
	/* year buttons side by side and wrapping, 220px minimum, auto-fit (not auto-fill) so leftover width goes to existing buttons.
	   rows start at their content and grow into free height up to 112px, about two buttons' worth, so one or two years
	   don't turn into slabs */
	.acc {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
		align-items: stretch;
		grid-auto-rows: minmax(auto, 72px);
		gap: 8px;
		margin-top: 16px;
	}
	/* the row is the button, clicking opens the popup so there's no open/closed state here */
	.yr {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		/* the two-line height, so a year with no school line still matches the rest */
		min-height: 46px;
		padding: 7px 12px;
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
		font-size: 0.95rem;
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
		font-size: 1.05rem;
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
	@media (max-width: 760px) {
		.close { display: none; }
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
	.scroll {
		min-height: 0;
		overflow-y: auto;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(360px, 100%), 1fr));
		align-content: start;
		gap: 16px;
	}
	.sem {
		min-width: 0;
		padding: 14px 16px 10px;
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
		grid-template-columns: minmax(0, 1fr) 20px 112px 36px;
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
	/* bleeds a little past the column edges so the highlight isn't flush with the text */
	.crow {
		margin: 0 -6px;
		padding-left: 6px;
		padding-right: 6px;
		border-radius: 8px;
		transition: background-color 0.15s ease, box-shadow 0.2s ease;
	}
	@media (hover: hover) {
		.crow:hover { background: var(--surface-2); }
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
		font-size: 11px;
		font-weight: 800;
		letter-spacing: 0.02em;
		padding: 2px 5px;
		margin-left: 5px;
		border-radius: 5px;
		background: var(--surface);
		border: 1px solid var(--border);
		color: var(--text-2);
	}
	.pbtns {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.witog { margin: 0 0 10px; }
	.wibar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-top: 12px;
	}
	.wibar .small {
		margin: 0;
	}
	/* same marker as an edited assignment in the class what-if */
	.crow.edited { box-shadow: inset 2px 0 0 var(--text-3); }
	.gedit {
		display: flex;
		align-items: center;
		justify-content: flex-end;
	}
	.rs {
		position: relative;
		display: grid;
		place-items: center;
		width: 18px;
		height: 18px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: none;
		color: var(--text-3);
		cursor: pointer;
		opacity: 0;
		pointer-events: none;
		transition: opacity 0.2s ease;
	}
	/* hit area grows up, down and right, not left over the grade field */
	.rs::after {
		content: '';
		position: absolute;
		inset: -13px -22px -13px -4px;
	}
	.crow.edited .pcw.on .rs { opacity: 1; pointer-events: auto; }
	.pcw {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: var(--text-3);
		transform: translateX(22px);
		transition: transform 0.7s cubic-bezier(0.3, 2.4, 0.5, 1), color 0.3s ease;
	}
	.pcw.on { color: var(--text); transform: none; }
	.pcw :global(input) { padding: 2px 8px; }
	.rs:hover { color: var(--text); background: var(--surface); }
	.fig { display: inline-grid; justify-items: end; }
	.fig > * { grid-area: 1 / 1; transition: opacity 0.32s ease, color 0.4s ease; }
	.fig .dc { opacity: 0; pointer-events: none; }
	.delta {
		font-size: 0.78rem;
		color: var(--bad);
		transition: color 0.2s ease;
	}
	.delta.up { color: var(--good); }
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
	.tile .delta {
		transition: filter 0.2s ease, color 0.2s ease;
	}
	.tile.incog .tyline,
	.tile.incog strong,
	.tile.incog .companion {
		filter: blur(11px);
	}
	.tile.incog .delta {
		filter: blur(11px);
	}
	.dcon .tile.incog .delta {
		filter: blur(11px) grayscale(1);
	}
	.tile.incog:hover .tyline,
	.tile.incog:hover strong,
	.tile.incog:hover .companion,
	.tile.incog:hover .delta,
	.tile.incog:focus-within .tyline,
	.tile.incog:focus-within strong,
	.tile.incog:focus-within .companion,
	.tile.incog:focus-within .delta {
		filter: none;
	}
	tr .num {
		transition: filter 0.2s ease;
	}
	tr.incog .num:not(.gcell) {
		filter: blur(6px);
	}
	tr.incog:hover .num:not(.gcell),
	tr.incog:focus-within .num:not(.gcell) {
		filter: none;
	}
	.acc .ygpa .num {
		transition: filter 0.2s ease;
	}
	.acc.incog .ygpa .num {
		filter: blur(7.5px);
	}
	.acc.incog .yr:hover .ygpa .num,
	.acc.incog .yr:focus-visible .ygpa .num {
		filter: none;
	}
	.scroll .sgpa .num {
		transition: filter 0.2s ease;
	}
	.scroll .crow .num {
		transition: filter 0.2s ease;
	}
	.scroll.incog .sgpa .num,
	.scroll.incog .crow .num:not(.gcell) {
		filter: blur(6px);
	}
	/* on a phone a tap leaves the dropdown hovered and focused, that isn't a reveal */
	.scroll.incog .sem:not(.dd):hover .sgpa .num,
	.scroll.incog .sem:not(.dd):focus-within .sgpa .num,
	.scroll.incog .crow:hover .num:not(.gcell),
	.scroll.incog .crow:focus-within .num:not(.gcell) {
		filter: none;
	}
	.scroll.incog .sem.dd .sgpa .fig.has .rv,
	.scroll.incog .sem:not(:hover):not(:focus-within) .sgpa .fig.has .rv,
	.scroll.incog .crow:not(:hover):not(:focus-within) .fig.has .rv {
		opacity: 0;
	}
	.scroll.incog .sem.dd .sgpa .fig.has .dc,
	.scroll.incog .sem:not(:hover):not(:focus-within) .sgpa .fig.has .dc,
	.scroll.incog .crow:not(:hover):not(:focus-within) .fig.has .dc {
		opacity: 1;
	}
	/* no decoy to swap to, so the grade colour goes too */
	.scroll.dcon.incog .crow:not(:hover):not(:focus-within) .fig:not(.has) .rv {
		filter: grayscale(1);
	}
	:global(:root[data-motion='reduce']) .tile .tyline,
	:global(:root[data-motion='reduce']) .tile strong,
	:global(:root[data-motion='reduce']) .tile .companion,
	:global(:root[data-motion='reduce']) .tile .delta,
	:global(:root[data-motion='reduce']) .fig > *,
	:global(:root[data-motion='reduce']) tr .num,
	:global(:root[data-motion='reduce']) .acc .ygpa .num,
	:global(:root[data-motion='reduce']) .scroll .sgpa .num,
	:global(:root[data-motion='reduce']) .scroll .crow .num,
	:global(:root[data-motion='reduce']) .crow,
	:global(:root[data-motion='reduce']) .rs,
	:global(:root[data-motion='reduce']) .pcw,
	:global(:root[data-motion='reduce']) .scroll .pcw :global(.pi input) {
		transition: none;
	}

	/* .scroll takes the overflow, the sheet's body never scrolls so its own fades stay off */
	@media (max-width: 760px) {
		.scroll {
			flex: 1 1 auto;
			min-height: 120px;
			overflow-x: hidden;
			gap: 8px;
			-webkit-mask-image: linear-gradient(to bottom, transparent, #000 var(--fd-t), #000 calc(100% - var(--fd-b)), transparent);
			mask-image: linear-gradient(to bottom, transparent, #000 var(--fd-t), #000 calc(100% - var(--fd-b)), transparent);
			transition: --fd-t 0.2s ease, --fd-b 0.2s ease;
		}
		.scroll.fdt { --fd-t: 28px; }
		.scroll.fdb { --fd-b: 36px; }
		.sem { padding: 0 12px; }
		.shead { margin-bottom: 0; }
		.shbtn {
			justify-content: flex-start;
			align-items: center;
			gap: 8px;
			width: calc(100% + 24px);
			min-height: 48px;
			margin: 0 -12px;
			padding: 0 12px;
			border: 0;
			border-radius: 12px;
			background: none;
			text-align: left;
			cursor: pointer;
		}
		.shbtn:focus-visible {
			outline: 2px solid var(--text-3);
			outline-offset: -2px;
		}
		.shbtn .sgpa { margin-left: auto; }
		.schev {
			flex: none;
			display: flex;
			color: var(--text-3);
			transform: rotate(-90deg);
			transition: transform 0.2s ease;
		}
		.schev.on { transform: rotate(90deg); }
		.sbody { padding-bottom: 8px; }
		.chead,
		.crow {
			grid-template-columns: minmax(0, 1fr) 14px 64px 34px;
			column-gap: 5px;
			transition: grid-template-columns 0.25s ease, background-color 0.15s ease, box-shadow 0.2s ease;
		}
		.scroll.wi :is(.chead, .crow) { grid-template-columns: minmax(0, 1fr) 14px 104px 34px; }
		.crow {
			min-height: 44px;
			padding-top: 2px;
			padding-bottom: 2px;
			font-size: 0.85rem;
		}
		.cname {
			display: -webkit-box;
			-webkit-box-orient: vertical;
			-webkit-line-clamp: 2;
			line-clamp: 2;
			white-space: normal;
			overflow-wrap: break-word;
		}
		.crow .gcell { font-size: 16px; }
		.pcw {
			gap: 3px;
			transform: translateX(25px);
		}
		.pcw.on { transform: none; }
		.pcw :global(.pi),
		.pcw :global(.dc.boxed) { gap: 2px; }
		.pcw :global(.bx) { width: 64px; padding: 0 6px; }
		.pcw :global(input) {
			width: 64px;
			min-height: 40px;
			padding: 2px 6px;
			scroll-margin-block: 44px;
		}
		.rs {
			width: 22px;
			height: 40px;
			border-radius: 8px;
		}
		.rs::after { inset: -2px -19px -2px -3px; }
	}
	@media (max-width: 760px) {
		:global(:root[data-motion='reduce']) .scroll,
		:global(:root[data-motion='reduce']) :is(.chead, .crow),
		:global(:root[data-motion='reduce']) .schev {
			transition: none;
		}
	}

	.bodywrap {
		position: relative;
		display: flex;
		flex-direction: column;
		flex: 1 1 auto;
		min-height: 0;
	}
	.hscroll {
		flex: 1 1 auto;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		/* room for the year buttons' hover lift and shadow, overflow would clip them */
		padding: 4px 2px 0;
		display: flex;
		flex-direction: column;
	}
	.hscroll > * { flex: none; }
	/* the year list takes what the table leaves so its rows can grow (capped by .acc), and pushes past it when there are
	   many (the area scrolls). breakpoints match the desktop-only/mobile-only switch, display here would beat its none */
	/* added classes sit beside the history at their own width, the history takes the rest */
	@media (min-width: 761px) {
		.hscroll > .histrow { flex: 1 0 auto; display: flex; align-items: stretch; gap: 20px; }
		.histrow > .histbox { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; }
		.addcol { flex: none; max-width: 340px; align-self: flex-start; }
		.addcol :global(.added) { margin-top: 24px; }
	}
	@media (max-width: 760px) {
		.hscroll > .histrow { flex: 1 0 auto; display: flex; flex-direction: column; }
		.histrow > .mobile-only {
			flex: 1 0 auto;
			display: flex;
			flex-direction: column;
		}
	}
	.hscroll .acc {
		flex: 1 0 auto;
		align-content: start;
	}
	.fade {
		position: absolute;
		left: 0;
		right: 0;
		height: 28px;
		z-index: 2;
		pointer-events: none;
		opacity: 0;
		transition: opacity 0.2s ease;
	}
	.fade.on {
		opacity: 1;
	}
	.fade.top {
		top: 0;
		background: linear-gradient(to bottom, var(--bg), transparent);
	}
	.fade.bottom {
		bottom: 0;
		background: linear-gradient(to bottom, transparent, var(--bg));
	}
	@media (max-width: 1024px) {
		.gpapage {
			height: max(calc(100dvh - 60px), 420px);
		}
	}
	@media (max-width: 760px) {
		.gpapage {
			height: max(calc(100dvh - 132px), 420px);
		}
		.gpahead {
			top: 18px;
			box-shadow: 0 -18px 0 var(--bg);
		}
	}
</style>
