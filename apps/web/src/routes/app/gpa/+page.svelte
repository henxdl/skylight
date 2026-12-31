<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { flip } from 'svelte/animate';
	import { fade, fly, slide } from 'svelte/transition';
	import AddedClasses from '$lib/components/AddedClasses.svelte';
	import CountUp from '$lib/components/CountUp.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Incog from '$lib/components/Incog.svelte';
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
	import { addedGpaCourses, courseGrade, currentSemester, emptyDualCredit, extraCourse, fmtPct, isoToday, prettyCourse, skywardCourses } from '$lib/derive';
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

	type Row = GpaCourse & { id: string; sem: 'S1' | 'S2'; wi: 'what-if' | 'added' | null; mine: string | null; real: number | null };

	const rowsOf = (wi: boolean): Row[] => {
		const extras = wi ? app.extra.map(extraCourse) : [];
		const added = new Set(extras.map((c) => c.id));
		const mine = addedGpaCourses(app.added, snap ? currentSemester(snap) : 'S1').map(({ label, ...r }): Row => ({ ...r, wi: null, mine: label, real: null }));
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
						mine: null,
						real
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
	let wiOn = $state(app.hasOverall());
	// the field shows 2 decimals, so typing back what it showed counts as the real grade, not an edit
	const same = (a: number, b: number) => Math.abs(a - b) < 0.005;
	// this year's semesters are typed straight in, over whatever skyward or the class what-ifs give
	const curEdit = (c: Row) => (c.wi === 'added' || c.mine != null ? null : (v: number | null) => app.setOverall(c.id, c.sem, v == null || (c.real != null && same(v, c.real)) ? null : v));
	const curEdited = (c: Row) => app.overall[c.id]?.[c.sem] != null;
	let hwi = $state<Record<string, number>>({});
	const hasHwi = $derived(Object.keys(hwi).length > 0);
	function setHwi(key: string, v: number | null, base: number) {
		if (v == null || same(v, base)) delete hwi[key];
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
		edit: ((v: number | null) => void) | null; // set on rows whose grade can be edited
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
	type Entry = { name: string; percent: number; id?: string; mine?: string | null; school?: string; schoolYear?: string; edit?: ((v: number | null) => void) | null; edited?: boolean; base?: number };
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
		edit: e.edit ?? null,
		base: e.base ?? e.percent,
		edited: e.edited ?? false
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
				courses: rows.map((c) => toAccCourse({ ...c, edit: curEdit(c), edited: curEdited(c), base: c.real ?? c.percent }))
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
					const base = c.grades[p]!;
					return { name: c.name, percent: hwi[key] ?? base, school: t.school, schoolYear: t.schoolYear, edit: (v: number | null) => setHwi(key, v, base), edited: key in hwi, base };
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

	let addedOpen = $state(false);
	const addedN = $derived(app.added.length);
	const dcN = $derived(snap ? emptyDualCredit(snap, app.added).length : 0);
	const dcNote = $derived(`${dcN} dual credit ${dcN === 1 ? 'class needs' : 'classes need'} a grade`);

	let histScroller = $state<HTMLDivElement | null>(null);
	const histCues = scrollCues(() => histScroller);

	interface YearRow {
		id: string;
		name: string;
		mine: string | null;
		level: string;
		rank: boolean;
		counted: boolean;
		edited: boolean;
		cells: (AccCourse | null)[];
	}
	const yearRows = $derived.by(() => {
		const y = historyYear;
		if (!y) return [];
		const byId = new Map<string, YearRow>();
		y.semesters.forEach((s, si) => {
			for (const c of s.courses) {
				let r = byId.get(c.id);
				if (!r) {
					r = { id: c.id, name: c.name, mine: c.mine, level: c.level, rank: c.rank, counted: false, edited: false, cells: y.semesters.map(() => null) };
					byId.set(c.id, r);
				}
				r.cells[si] = c;
				r.counted ||= c.counted;
				r.edited ||= c.edited;
			}
		});
		return [...byId.values()];
	});
	const countedRows = $derived(yearRows.filter((r) => r.counted));
	const offRows = $derived(yearRows.filter((r) => !r.counted));
	const editable = $derived(historyYear?.semesters.some((s) => s.courses.some((c) => c.edit)) ?? false);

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
	let undoHwi = $state<{ hwi: Record<string, number>; ov: Record<string, Record<string, number>> } | null>(null);
	let undoT: ReturnType<typeof setTimeout> | undefined;
	const hasAnyWi = $derived(hasHwi || app.hasOverall());
	function resetAll() {
		undoHwi = { hwi, ov: $state.snapshot(app.overall) };
		hwi = {};
		app.resetOverall();
		clearTimeout(undoT);
		undoT = setTimeout(() => (undoHwi = null), UNDO_MS);
	}
	function undoReset() {
		if (undoHwi) {
			hwi = undoHwi.hwi;
			for (const [id, ps] of Object.entries(undoHwi.ov)) for (const [p, v] of Object.entries(ps)) app.setOverall(id, p, v);
		}
		undoHwi = null;
		clearTimeout(undoT);
	}
	function setWi(v: boolean) {
		wiOn = v;
		if (v) return;
		hwi = {};
		app.resetOverall();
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
			if (scroller.contains(n) || historyYear || addedOpen) return true;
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
			if (!locked || !scroller || historyYear || addedOpen || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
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
	<div class="addrow">{@render addedBtn()}</div>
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
			<span class="tyline faint num">This year <b><CountUp value={g2(t.thisYear)} decimals={2} duration={450} /></b>{#if curWi}<em class="wimark">what-if</em>{/if}</span>
			<strong class="num"><CountUp value={g2(t.big)} decimals={2} duration={450} /></strong>
			<span class="label">{t.label}</span>
			{#if t.delta != null}<span class="delta num" class:up={t.delta > 0} title="Change from your real GPA" transition:grow>{t.delta > 0 ? '+' : ''}<CountUp value={t.delta} decimals={2} duration={450} /></span>{/if}
			<span class="companion num" title="Finished semesters only">Finished only <b><CountUp value={g2(t.small)} decimals={2} duration={450} /></b></span>
		</div>
	{/each}
</div>

<div class="bodywrap">
<i class="fade top pgfade" class:on={cues.past} aria-hidden="true"></i>
<div class="hscroll edges" class:fdt={cues.past} class:fdb={cues.more} bind:this={scroller}>
<div class="card desktop-only">
	<div class="cardhead">
		<h2>This year</h2>
		<div class="chtools">
			{#if hasAnyWi}<button class="btn rsbtn" type="button" transition:fly={{ x: 16, duration: ms(260), easing: cubicOut }} onclick={resetAll}>Reset all</button>{:else if undoHwi}<button class="btn rsbtn" type="button" transition:fly={{ x: 16, duration: ms(260), easing: cubicOut }} onclick={undoReset}>Undo reset</button>{/if}
			{#if counted.length}<div class="chtog" title="Type a grade to see how it would change your GPA"><Toggle label="What-if" checked={wiOn} onchange={setWi} /></div>{/if}
			{@render addedBtn()}
		</div>
	</div>
	{#if counted.length === 0}
		<p class="muted">No semester grades this year yet.</p>
	{:else}
		<table>
			<thead>
				<tr
					><th>Course</th><th>Level</th><th>Semester</th><th class="r">Grade</th><th class="r"
						>Unweighted</th
					><th class="r">Weighted</th><th class="c">Ranked</th></tr
				>
			</thead>
			<tbody>
				{#each counted as c, i (c.id + c.sem)}
					<!-- a course's second semester sits under the first, so its name, level and rank aren't repeated -->
					{@const first = counted[i - 1]?.id !== c.id}
					{@const set = curEdit(c)}
					<tr data-ig class:incog={app.incognito} class:cont={!first} animate:flip={{ duration: ms(320), easing: cubicOut }} in:fade={{ duration: ms(260), delay: ms(120) }} out:fade={{ duration: ms(140) }}>
						<td>{#if first}{c.mine ?? prettyCourse(c.name)}{#if c.mine != null}<em class="tag">added by you</em>{/if}{/if}</td>
						<td class="muted">{first ? levelLabel(c.name) : ''}</td>
						<td class="muted"
							>{c.sem === 'S1' ? 'Sem 1' : 'Sem 2'}{#if c.finished === false}<em class="tag">in progress</em>{/if}{#if c.wi}<em class="tag">{c.wi}</em>{/if}</td
						>
						<td class="r num gcell" class:ed={wiOn && curEdited(c)} style:color={gradeColor(c.percent)}>
							{#if set}
								<span class="pcw" class:on={wiOn}>
									<Incog seed="gpa|{c.name}|{c.sem}" has={c.percent != null} boxed={wiOn}><PctInput ghost={!wiOn} color={gradeColor(c.percent)} label="{prettyCourse(c.name)} {c.sem === 'S1' ? 'Sem 1' : 'Sem 2'}" value={c.percent ?? null} onchange={set} /></Incog>
									<button class="rs" type="button" tabindex={wiOn && curEdited(c) ? 0 : -1} aria-hidden={!wiOn || !curEdited(c)} aria-label="Reset {prettyCourse(c.name)} {c.sem === 'S1' ? 'Sem 1' : 'Sem 2'}" title="Reset" onclick={() => set(null)}><Icon name="x" size={12} /></button>
								</span>
							{:else}
								<Incog seed="gpa|{c.name}|{c.sem}" has={c.percent != null}>{fmtPct(c.percent)}</Incog>
							{/if}
						</td>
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
	{#if hasAnyWi}
		<div class="wibar" transition:slide={{ duration: ms(220) }}>
			<span class="faint small">What-if is on, GPA figures include your edits.</span>
			<button class="btn rsbtn" type="button" onclick={resetAll}>Reset all</button>
		</div>
	{:else if undoHwi}
		<div class="wibar" transition:slide={{ duration: ms(220) }}>
			<span class="faint small" role="status">What-ifs cleared.</span>
			<button class="btn rsbtn" type="button" onclick={undoReset}>Undo</button>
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
		<div class="acc" class:incog={app.incognito}>
			{@render yearList(priorAccYears)}
		</div>
	{:else}
		{#if snap && !history}
			<p class="faint small">
				Academic history couldn't be read on the last sync, so prior years aren't included.
			</p>
		{/if}
	{/if}
</div>

<!-- phone-only: this year folds into the same list, no room for a separate table -->
<div class="mobile-only">
	{@render wibar()}
	<div class="acc" class:incog={app.incognito}>
		{@render yearList(accYears)}
	</div>
	<div class="addrow">{@render addedBtn()}</div>
</div>
</div>

</div>
<i class="fade bottom pgfade" class:on={cues.more} aria-hidden="true"></i>
</div>
</div>
{/if}

{#snippet addedBtn()}
	<button
		type="button"
		class="btn addbtn"
		aria-haspopup="dialog"
		aria-expanded={addedOpen}
		aria-label="Classes not in Skyward{addedN ? `, ${addedN} added` : ''}{dcN ? `, ${dcNote}` : ''}"
		onclick={() => (addedOpen = true)}
	>
		<Icon name="plus" size={14} />
		<span>Classes not in Skyward</span>
		{#if addedN}<span class="cnt num" aria-hidden="true">{addedN}</span>{/if}
		{#if dcN}<i class="dot" aria-hidden="true" title={dcNote}></i>{/if}
	</button>
{/snippet}

{#snippet wiHint()}Type a grade to see how it would change your GPA.{app.persistWhatIf ? '' : ' Nothing is saved.'}{/snippet}

{#snippet fig(v: number | null, d: number | null, col?: string, dcol?: string)}
	<span class="fig" class:has={decoyOn && d != null}>
		<span class="rv" style:color={col}>{fmt(v)}</span>
		{#if decoyOn && d != null}<span class="dc" aria-hidden="true" style:color={dcol}>{d.toFixed(2)}</span>{/if}
	</span>
{/snippet}

{#snippet cell(y: AccYear, s: AccSem, c: AccCourse | null)}
	{#if c}
		{@const ds = dseed(y.id, s.id, c.name)}
		{@const dpct = decoyPct(ds)}
		<span class="cell" class:ed={c.edited}>
			{#if c.edit}
				{@const set = c.edit}
				<span class="gcell gedit">
					<span class="pcw" class:on={wiOn}>
						<Incog seed={ds} has={c.percent != null} boxed={wiOn}><PctInput ghost={!wiOn} color={gradeColor(c.percent)} label="{prettyCourse(c.name)} {s.label}" value={c.percent} onchange={set} /></Incog>
						<button class="rs" type="button" tabindex={wiOn && c.edited ? 0 : -1} aria-hidden={!wiOn || !c.edited} aria-label="Reset {prettyCourse(c.name)} {s.label}" title="Reset" onclick={() => set(null)}><Icon name="x" size={12} /></button>
					</span>
				</span>
			{:else}
				<span class="gcell num" style:color={gradeColor(c.percent)}><Incog seed={ds} has={c.percent != null}>{fmtPct(c.percent)}</Incog></span>
			{/if}
			<span class="pts num">{@render fig(c.pts, c.pts != null ? kindPts(c.name, dpct) : null)}</span>
		</span>
	{:else}
		<span class="cell"><span class="gcell faint">–</span><span class="pts faint">–</span></span>
	{/if}
{/snippet}

{#snippet crow(y: AccYear, r: YearRow, i: number)}
	<div class="crow" data-ig class:incog={app.incognito} class:off={!r.counted} class:edited={r.edited} style:--i={Math.min(i, 14)}>
		<span class="cname">
			<span class="nm" title={r.mine ?? prettyCourse(r.name)}>{r.mine ?? prettyCourse(r.name)}</span>
			{#if r.level !== 'Regular'}<em class="tag">{r.level}</em>{/if}
			{#if r.mine != null}<em class="tag">added by you</em>{/if}
			{#if r.counted && !r.rank}<em class="tag">not ranked</em>{/if}
			{#if r.edited}<em class="tag">what-if</em>{/if}
		</span>
		{#each y.semesters as s, si (s.id)}{@render cell(y, s, r.cells[si] ?? null)}{/each}
	</div>
{/snippet}

{#if addedOpen}<AddedClasses onclose={() => (addedOpen = false)} />{/if}

{#if historyYear && !app.hideGpa}
	{@const hy = historyYear}
	<Sheet bind:panel={historyPanel} onclose={closeYear} labelledby="history-popup-title" fill width="760px" maxh="min(88vh, 820px)" pad="20px 24px" phonePad="4px 16px calc(16px + env(safe-area-inset-bottom, 0px))">
		<header class="phead">
			<div class="ptitle">
				<h2 id="history-popup-title">{hy.label}</h2>
				{#if hy.current || hy.school}<p class="faint small psub">{hy.current ? 'In progress' : hy.school}</p>{/if}
			</div>
			<div class="yg" class:incog={app.incognito}>
				<span class="num">{fmt(hy.gpa)}</span>
				<span class="faint">{gpaKindLabel}</span>
			</div>
			<button class="close" type="button" onclick={closeYear} aria-label="Close"><Icon name="x" size={18} /></button>
		</header>
		<dl class="strip" class:incog={app.incognito}>
			{#each hy.semesters as s (s.id)}
				<div class="st">
					<dt>{s.label} GPA{#if s.current}<em class="inprog">In progress</em>{/if}</dt>
					<dd class="num g">{@render fig(s.gpa, s.dgpa)}</dd>
				</div>
			{/each}
			<div class="st">
				<dt>Classes counted</dt>
				<dd class="num">{countedRows.length}{#if offRows.length}<span class="faint"> of {yearRows.length}</span>{/if}</dd>
			</div>
		</dl>
		{#if editable || hasAnyWi || undoHwi}
			<div class="tools">
				{#if editable}
					<div class="witog">
						<Toggle label="What-if" checked={wiOn} onchange={setWi}>{@render wiHint()}</Toggle>
					</div>
				{/if}
				{#if hasAnyWi}<button class="btn rsbtn" type="button" transition:fly={{ x: 16, duration: ms(260), easing: cubicOut }} onclick={resetAll}>Reset all</button>{:else if undoHwi}<button class="btn rsbtn" type="button" transition:fly={{ x: 16, duration: ms(260), easing: cubicOut }} onclick={undoReset}>Undo reset</button>{/if}
			</div>
		{/if}
		<div class="list" style:--n={hy.semesters.length}>
			<div class="chead" aria-hidden="true">
				<span class="hname">Class</span>
				{#each hy.semesters as s (s.id)}<span class="cell"><span class="gcell">{s.label}</span><span class="pts" title="{gpaKindLabel} points">Pts</span></span>{/each}
			</div>
			<div class="scroll" class:dcon={decoyOn} class:wi={wiOn} class:incog={app.incognito} class:fdt={histCues.past} class:fdb={histCues.more} bind:this={histScroller}>
				{#each countedRows as r, i (r.id)}{@render crow(hy, r, i)}{/each}
				{#if offRows.length}
					<p class="grp">Not counted in GPA</p>
					{#each offRows as r, i (r.id)}{@render crow(hy, r, countedRows.length + i)}{/each}
				{/if}
			</div>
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
		color: var(--text-3);
		font-size: var(--fs-sm);
		font-weight: 600;
		letter-spacing: 0.02em;
	}
	.sysbadge.post { color: var(--accent); }
	/* clips the incoming label so it rolls in instead of floating over the title */
	.sysbadge { display: inline-grid; overflow: hidden; transition: color 0.3s ease; }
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
		font-size: var(--fs-sm);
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
		font-size: var(--fs-sm);
		font-weight: 400;
	}
	.tyline {
		font-size: var(--fs-sm);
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
		font-size: var(--fs-xl);
		font-weight: 600;
		line-height: 1.1;
	}
	.tile .label {
		color: var(--text-2);
		font-size: var(--fs-base);
	}
	.tile .companion {
		color: var(--text-3);
		font-size: var(--fs-sm);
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
		font-size: var(--fs-sm);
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
		font-size: var(--fs-sm);
		font-weight: 400;
		text-align: left;
		text-transform: none;
		letter-spacing: normal;
		color: var(--text-2);
		line-height: 1.45;
	}
	.tag {
		font-style: normal;
		font-size: var(--fs-sm);
		margin-left: 8px;
		color: var(--text-3);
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
			font-size: var(--fs-2xl);
			letter-spacing: -0.035em;
		}
		.tile .companion {
			font-size: var(--fs-sm);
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
		font-size: var(--fs-base);
		font-weight: 700;
	}
	.ysub {
		font-size: var(--fs-sm);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.cnt { flex: none; color: var(--text-3); font-size: var(--fs-sm); font-weight: 700; }
	.cardhead { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
	.chtools { display: flex; align-items: center; gap: 16px; }
	.chtog { width: 128px; }
	/* no taller than the switch beside it, so showing it never pushes the row */
	.rsbtn { min-height: 0; height: 26px; padding: 0 10px; font-size: var(--fs-sm); line-height: 1; }
	td.gcell .pcw { justify-content: flex-end; }
	td.gcell.ed .pcw.on :global(input) { border-color: var(--text-3); }
	td.gcell.ed .pcw.on .rs { opacity: 1; pointer-events: auto; }
	.addbtn { display: inline-flex; align-items: center; gap: 7px; min-height: 34px; padding: 0 12px; font-size: var(--fs-sm); }
	.addbtn .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--warn); }
	.addrow { display: flex; margin-top: 12px; }
	.addrow .addbtn { width: 100%; justify-content: center; }
	@media (min-width: 761px) { .addrow .addbtn { width: auto; } }
	.ygpa {
		display: flex;
		align-items: baseline;
		gap: 6px;
		font-size: var(--fs-sm);
	}
	.ygpa .num {
		font-size: var(--fs-md);
		font-weight: 700;
		color: var(--text);
	}
	/* plain forward arrow, same "leads somewhere" cue as settings' category rows */
	.chev {
		display: flex;
		flex: none;
		color: var(--text-3);
	}

	.phead {
		display: flex;
		align-items: flex-start;
		gap: 16px;
		flex: none;
		margin-bottom: 16px;
	}
	.ptitle { flex: 1 1 auto; min-width: 0; }
	.phead h2 {
		margin: 0;
		font-size: var(--fs-lg);
		line-height: 1.15;
		letter-spacing: var(--ls-lg);
	}
	.psub { margin: 4px 0 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.yg { display: flex; flex-direction: column; align-items: flex-end; flex: none; font-size: var(--fs-sm); }
	.yg .num {
		font-size: var(--fs-lg);
		font-weight: 700;
		line-height: 1.15;
		color: var(--text);
		transition: filter 0.2s ease;
	}
	.yg.incog:not(:hover) .num { filter: blur(7.5px); }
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
		transition: color 0.2s ease;
	}
	.close:hover { color: var(--text); }
	.close:focus-visible { outline: 2px solid var(--text-3); outline-offset: 2px; }
	@media (max-width: 760px) {
		.close { display: none; }
	}
	.strip {
		display: flex;
		flex: none;
		margin: 0 0 12px;
		padding: 12px 0;
		border-block: 1px solid var(--border);
	}
	.st { flex: 1 1 0; min-width: 0; padding: 0 12px; }
	.st:first-child { padding-left: 0; }
	.st + .st { border-left: 1px solid var(--border); }
	.st dt { font-size: var(--fs-sm); color: var(--text-3); }
	.st dd { margin: 4px 0 0; font-size: var(--fs-md); font-weight: 700; }
	.st dd .faint { font-size: var(--fs-sm); font-weight: 500; }
	.st .g { transition: filter 0.2s ease; }
	.strip.incog .st:not(:hover) .g { filter: blur(6px); }
	.strip.incog .st:not(:hover) .fig.has .rv { opacity: 0; }
	.strip.incog .st:not(:hover) .fig.has .dc { opacity: 1; }
	.inprog {
		margin-left: 8px;
		font-style: normal;
		font-weight: 600;
		color: var(--warn);
	}
	.tools {
		display: flex;
		align-items: center;
		gap: 12px;
		flex: none;
		margin-bottom: 12px;
	}
	.witog { flex: 1 1 auto; min-width: 0; }
	.tools > .btn { margin-left: auto; }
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
	.list { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; }
	.chead,
	.crow {
		display: grid;
		grid-template-columns: minmax(0, 1fr) repeat(var(--n), 156px);
		align-items: center;
		column-gap: 12px;
	}
	/* same gutter as the scroller below, so the columns stay aligned when a scrollbar shows */
	.chead {
		flex: none;
		padding: 0 8px 8px;
		overflow: hidden;
		scrollbar-gutter: stable;
		font-size: var(--fs-sm);
		color: var(--text-3);
		border-bottom: 1px solid var(--border);
	}
	.cell {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 40px;
		align-items: center;
		justify-items: end;
		column-gap: 8px;
	}
	.pts { color: var(--text-2); font-size: var(--fs-sm); }
	.chead .pts { color: var(--text-3); }
	.scroll {
		flex: 1 1 auto;
		min-height: 0;
		overflow-y: auto;
		overflow-x: hidden;
		scrollbar-gutter: stable;
		padding: 4px 0;
		-webkit-mask-image: linear-gradient(to bottom, transparent, #000 var(--fd-t), #000 calc(100% - var(--fd-b)), transparent);
		mask-image: linear-gradient(to bottom, transparent, #000 var(--fd-t), #000 calc(100% - var(--fd-b)), transparent);
		transition: --fd-t 0.2s ease, --fd-b 0.2s ease;
	}
	.scroll.fdt { --fd-t: 28px; }
	.scroll.fdb { --fd-b: 36px; }
	.crow {
		min-height: 40px;
		padding: 4px 8px;
		font-size: var(--fs-sm);
		border-radius: var(--radius-sm);
		transition: background-color 0.15s ease, box-shadow 0.2s ease;
		animation: rowin 0.3s cubic-bezier(0.2, 0.7, 0.2, 1) both;
		animation-delay: calc(var(--i) * 18ms);
	}
	@keyframes rowin { from { opacity: 0; transform: translateY(4px); } }
	@media (hover: hover) {
		.crow:hover { background: var(--surface-2); }
	}
	/* grayed out, not hidden, so you can still see what the school recorded */
	.crow.off { opacity: 0.5; }
	/* same marker as an edited assignment in the class what-if */
	.crow.edited { box-shadow: inset 2px 0 0 var(--text-3); }
	.grp {
		margin: 12px 0 4px;
		padding: 0 8px;
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--text-3);
	}
	.cname { display: flex; align-items: center; gap: 8px; min-width: 0; }
	.nm { min-width: 0; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.cname .tag { flex: none; margin: 0; }
	.gcell { min-width: 0; }
	.gedit { display: flex; align-items: center; justify-content: flex-end; }
	.cell.ed .pcw.on :global(input) { border-color: var(--text-3); }
	/* hangs off the left of the field so the grades line up flush right whether or not it shows */
	.rs {
		position: absolute;
		top: 50%;
		right: 100%;
		margin-right: 2px;
		transform: translateY(-50%);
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
	/* hit area grows up, down and left, not right over the grade field */
	.rs::after {
		content: '';
		position: absolute;
		inset: -13px -4px -13px -10px;
	}
	.cell.ed .pcw.on .rs { opacity: 1; pointer-events: auto; }
	/* off, the grade slides over the space the steppers keep, so it sits flush right like the other columns */
	.pcw {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 4px;
		transform: translateX(18px);
		transition: transform 0.7s cubic-bezier(0.3, 2.4, 0.5, 1);
	}
	.pcw.on { transform: none; }
	.pcw :global(input) { padding: 2px 6px; }
	.pcw :global(.bx) { width: 56px; }
	.rs:hover { color: var(--text); background: var(--surface); }
	.rs:focus-visible { outline: 2px solid var(--text-3); outline-offset: 1px; }
	.fig { display: inline-grid; justify-items: end; }
	.fig > * { grid-area: 1 / 1; transition: opacity 0.32s ease, color 0.4s ease; }
	.fig .dc { opacity: 0; pointer-events: none; }
	.delta {
		font-size: var(--fs-sm);
		color: var(--bad);
		transition: color 0.2s ease;
	}
	.delta.up { color: var(--good); }

	/* incognito: the three headline tiles blur their numbers as a unit, labels stay legible */
	/* year GPAs blur in the row list (.acc), an open popup's figures blur and reveal on hover/focus */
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
	.scroll .crow .pts,
	.scroll .crow .gcell {
		transition: filter 0.2s ease;
	}
	.scroll.incog .crow:not(:hover):not(:focus-within) .pts {
		filter: blur(6px);
	}
	.scroll.incog .crow:not(:hover):not(:focus-within) .fig.has .rv {
		opacity: 0;
	}
	.scroll.incog .crow:not(:hover):not(:focus-within) .fig.has .dc {
		opacity: 1;
	}
	/* no decoy to swap to, so the grade colour goes too */
	.scroll.incog:not(.dcon) .crow:not(:hover):not(:focus-within) .gcell {
		filter: grayscale(1);
	}
	:global(:root[data-motion='reduce']) .tile .tyline,
	:global(:root[data-motion='reduce']) .tile strong,
	:global(:root[data-motion='reduce']) .tile .companion,
	:global(:root[data-motion='reduce']) .tile .delta,
	:global(:root[data-motion='reduce']) .fig > *,
	:global(:root[data-motion='reduce']) tr .num,
	:global(:root[data-motion='reduce']) .acc .ygpa .num,
	:global(:root[data-motion='reduce']) .yg .num,
	:global(:root[data-motion='reduce']) .st .g,
	:global(:root[data-motion='reduce']) .scroll,
	:global(:root[data-motion='reduce']) .scroll .crow .pts,
	:global(:root[data-motion='reduce']) .scroll .crow .gcell,
	:global(:root[data-motion='reduce']) .rs,
	:global(:root[data-motion='reduce']) .pcw,
	:global(:root[data-motion='reduce']) .scroll .pcw :global(.pi input) {
		transition: none;
	}
	:global(:root[data-motion='reduce']) .crow { transition: none; animation: none; }

	@media (max-width: 760px) {
		.phead { gap: 12px; margin-bottom: 12px; }
		.phead h2, .yg .num { font-size: var(--fs-lg); }
		.st { padding: 0 8px; }
		.st dd { font-size: var(--fs-md); }
		.chead,
		.crow {
			grid-template-columns: repeat(var(--n), minmax(0, 1fr));
			column-gap: 12px;
		}
		.chead { padding: 0 0 8px; }
		.hname { display: none; }
		.crow { row-gap: 4px; min-height: 0; padding: 8px 0; border-radius: 0; }
		.crow + .crow { border-top: 1px solid var(--border); }
		.cname { grid-column: 1 / -1; flex-wrap: wrap; row-gap: 4px; }
		.nm { flex: 0 1 auto; }
		.cell { grid-template-columns: minmax(0, 1fr) 34px; column-gap: 6px; }
		.gcell { font-size: var(--fs-md); }
		.grp { padding: 0; }
		.pcw { gap: 3px; }
		.pcw :global(.pi),
		.pcw :global(.dc.boxed) { gap: 2px; }
		.pcw :global(.bx) { width: 54px; padding: 0 6px; }
		.pcw :global(input) {
			width: 54px;
			min-height: 40px;
			padding: 2px 6px;
			scroll-margin-block: 44px;
		}
		.rs {
			width: 22px;
			height: 40px;
			border-radius: var(--radius-sm);
		}
		.rs::after { inset: -2px -3px -2px -8px; }
	}
	/* no steppers on touch, so nothing to slide over */
	@media (hover: none), (pointer: coarse) {
		.pcw { transform: none; }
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
	@media (min-width: 761px) {
		.hscroll > .histrow { flex: 1 0 auto; display: flex; align-items: stretch; }
		.histrow > .histbox { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; }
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
