<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script module lang="ts">
	let seq = 0;
</script>

<script lang="ts">
	// courseId is a prop, not read from page.params, so the sheet can stay open over any page
	import { untrack } from 'svelte';
	import { backOut, cubicOut } from 'svelte/easing';
	import { fade, fly, scale, slide } from 'svelte/transition';
	import CountUp from '$lib/components/CountUp.svelte';
	import GradeChart from '$lib/components/GradeChart.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Select from '$lib/components/Select.svelte';
	import Incog from '$lib/components/Incog.svelte';
	import PctInput from '$lib/components/PctInput.svelte';
	import PeriodSelect from '$lib/components/PeriodSelect.svelte';
	import Toggle from '$lib/components/Toggle.svelte';
	import ToolPopup from '$lib/components/ToolPopup.svelte';
	import { gradeColor, letter } from '$lib/color';
	import { haptic } from '$lib/haptics';
	import { gotoApp } from '$lib/navigate';
	import { showToast } from '$lib/toast.svelte';
	import { decoyHistory, decoyPct } from '$lib/decoy';
	import { ms, reducedMotion } from '$lib/motion';
	import { scrollCues } from '$lib/scrollCues.svelte';
	import { app } from '$lib/state.svelte';
	import { trackFeature } from '$lib/analytics';
	import { GRADE_DP, courseGrade, fmtDate, fmtDelta, fmtGrade, fmtPct, isNineWeeks, latestPeriod, ovEdited, overrideNote, overrideOf, periodLabel, periodName, periodView, prettyCourse, selectablePeriods, shownGrade, wiEdited } from '$lib/derive';
	import { PLANO_PERIOD_RULES, basePoints, countsInGpa, improveTip, neededExamFor, neededScore, round, weightedPoints, type HistoryPoint, type SnapshotAssignment, type TeacherOverride } from '@skylight/core';

	let { courseId, highlightIds = null, highlightPeriod = null, embedded = false }: { courseId: string; highlightIds?: readonly string[] | null; highlightPeriod?: string | null; embedded?: boolean } = $props();
	const highlightSet = $derived(highlightIds?.length ? new Set(highlightIds) : null);
	// rows whose arrival pulse has played, hover stays off until then so it can't fight the animation
	let pulsed = $state<ReadonlySet<string>>(new Set());
	const pulsing = (id: string | undefined): boolean => !!id && !!highlightSet?.has(id) && !pulsed.has(id);
	// svelte prefixes scoped keyframe names, and the row's own children (count-ups, incog) animate too
	function pulseEnd(e: AnimationEvent, id: string | undefined) {
		if (!id || !/highlight-(pulse|card)$/.test(e.animationName)) return;
		pulsed = new Set([...pulsed, id]);
	}

	// scroll to the row too, delayed so it doesn't fight the sheet's open transition
	// the table row and phone card share the attribute, only one is showing
	$effect(() => {
		const ids = highlightSet;
		if (!ids?.size) return;
		const t = setTimeout(() => {
			for (const id of ids) {
				const row = [...document.querySelectorAll<HTMLElement>(`[data-assignment-id="${CSS.escape(id)}"]`)].find((el) => el.offsetParent);
				if (row) {
					row.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'center' });
					break;
				}
			}
		}, 350);
		return () => clearTimeout(t);
	});

	const course = $derived(app.snapshot?.courses.find((c) => c.id === courseId));
	const CFG = $derived(app.gpaCfg);
	// never stored anywhere: every open starts on the latest nine weeks (or the period an activity entry points at),
	// a pick in here only lasts until this component unmounts with the popup
	let picked = $state<string | null>(null);
	const period = $derived(
		picked ??
			highlightPeriod ??
			(app.snapshot ? (selectablePeriods(app.snapshot).filter(isNineWeeks).at(-1) ?? latestPeriod(app.snapshot)) : app.period)
	);
	// 1 going to a later period, -1 to an earlier one, read when the pane transitions run
	let dir = $state(1);
	// where a swipe let go of the old pane, null when the picker changed it
	let swipeFrom = $state<number | null>(null);
	const order = $derived(app.snapshot ? selectablePeriods(app.snapshot) : []);
	function pick(p: string, from: number | null = null) {
		dir = order.indexOf(p) >= order.indexOf(period) ? 1 : -1;
		swipeFrom = from;
		picked = p;
		loosen(ms(320));
	}
	// old pane fades fast, new one slides in from the side it is heading to
	function enter(_node: Element, { dir: d, from }: { dir: number; from: number | null }) {
		const dist = from == null ? 14 : 48;
		return {
			duration: ms(220),
			delay: ms(60),
			easing: backOut,
			css: (t: number, u: number) => `transform: translateX(${d * dist * u}px); opacity: ${Math.min(1, t * 1.6)}`
		};
	}
	function leave(_node: Element, { dir: d, from }: { dir: number; from: number | null }) {
		const dist = from == null ? 6 : 60;
		return {
			duration: ms(from == null ? 110 : 160),
			easing: cubicOut,
			css: (t: number, u: number) => `transform: translateX(${(from ?? 0) - d * dist * u}px); opacity: ${t}; pointer-events: none`
		};
	}

	const SWIPE = 50;
	let swipeX = $state(0);
	let swipeLive = $state(false);
	let swipeBack = $state(false);
	function swipe(node: HTMLElement) {
		let x0 = 0;
		let y0 = 0;
		let dx = 0;
		let dy = 0;
		let mode: 'idle' | 'wait' | 'x' = 'idle';
		const step = (d: number): string | undefined => order[order.indexOf(period) + d];
		// the chart scrubs sideways, so own touch-action or sideways scroll keeps the gesture
		function claimed(t: EventTarget | null): boolean {
			const el = t as Element | null;
			if (el?.closest?.('input, textarea, select, [role="slider"], [contenteditable]')) return true;
			for (let n = el; n && n !== node; n = n.parentElement) {
				const cs = getComputedStyle(n);
				if (!/^(auto|manipulation)$/.test(cs.touchAction)) return true;
				if (n.scrollWidth > n.clientWidth && /auto|scroll/.test(cs.overflowX)) return true;
			}
			return false;
		}
		const start = (e: TouchEvent) => {
			const t = e.touches[0];
			mode = 'idle';
			if (!t || e.touches.length > 1 || order.length < 2 || claimed(e.target)) return;
			// ios takes swipes from the screen edge as history back, which closes the sheet
			if (t.clientX < 24 || t.clientX > innerWidth - 24) return;
			x0 = t.clientX;
			y0 = t.clientY;
			dx = dy = 0;
			mode = 'wait';
		};
		const move = (e: TouchEvent) => {
			const t = e.touches[0];
			if (mode === 'idle' || !t) return;
			if (e.touches.length > 1) return end();
			dx = t.clientX - x0;
			dy = t.clientY - y0;
			if (mode === 'wait') {
				if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) mode = 'idle';
				else if (Math.abs(dx) > 12 && Math.abs(dx) > 1.5 * Math.abs(dy)) {
					mode = 'x';
					swipeLive = true;
				}
				if (mode !== 'x') return;
			}
			if (e.cancelable) e.preventDefault();
			if (!ms(1)) return;
			swipeX = step(dx < 0 ? 1 : -1) ? dx * 0.5 : Math.sign(dx) * Math.min(36, Math.abs(dx) * 0.2);
		};
		const end = () => {
			const was = mode;
			mode = 'idle';
			if (was !== 'x') return;
			swipeLive = false;
			const next = Math.abs(dx) > SWIPE && Math.abs(dx) > 1.5 * Math.abs(dy) ? step(dx < 0 ? 1 : -1) : undefined;
			swipeBack = !next;
			if (next) {
				haptic('tick');
				const from = swipeX;
				swipeX = 0;
				pick(next, from);
			} else swipeX = 0;
		};
		node.addEventListener('touchstart', start, { passive: true });
		node.addEventListener('touchmove', move, { passive: false });
		node.addEventListener('touchend', end);
		node.addEventListener('touchcancel', end);
		return {
			destroy: () => {
				node.removeEventListener('touchstart', start);
				node.removeEventListener('touchmove', move);
				node.removeEventListener('touchend', end);
				node.removeEventListener('touchcancel', end);
			}
		};
	}
	function scroller(node: HTMLElement): HTMLElement {
		for (let el = node.parentElement; el; el = el.parentElement) {
			if (/auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
		}
		return document.documentElement;
	}
	const SPLIT = '(min-width: 901px)';
	// overflow comes off the hold, so reserved space can't be scrolled to
	let reserve = $state(0);
	let scEl = $state<HTMLElement | null>(null);
	const cues = scrollCues(() => scEl);
	let listEl = $state<HTMLElement | null>(null);
	const lcues = scrollCues(() => listEl);
	let loose: ReturnType<typeof setTimeout> | null = null;
	let refit = () => {};
	function hold(node: HTMLElement) {
		const sc = scroller(node);
		scEl = sc;
		const fit = () => {
			// the split layout has a fixed height, a held reserve would keep it from ever shrinking
			if (matchMedia(SPLIT).matches) return void (reserve = 0);
			const h = node.offsetHeight;
			if (h) reserve = Math.max(0, h - Math.max(0, sc.scrollHeight - sc.clientHeight));
		};
		refit = fit;
		const ro = new ResizeObserver(() => {
			if (!loose) fit();
		});
		ro.observe(node);
		ro.observe(sc);
		return {
			destroy: () => {
				ro.disconnect();
				if (loose) clearTimeout(loose);
			}
		};
	}
	// the phone sheet sizes to its content, a held reserve would stop it shrinking on collapse
	function loosen(d: number) {
		if (!matchMedia('(max-width: 760px)').matches) return;
		reserve = 0;
		if (loose) clearTimeout(loose);
		loose = setTimeout(() => {
			loose = null;
			refit();
		}, d + 60);
	}
	const editable = $derived(isNineWeeks(period));
	const source = $derived(course?.periods[period]);

	const wi = $derived(course ? (app.whatIf[course.id]?.[period] ?? null) : null);
	const ov = $derived(!editable && course ? app.overall[course.id] : undefined);
	const view = $derived(course ? periodView(course, period, app.whatIf[course.id], ov) : null);
	const base = $derived(course ? periodView(course, period, {}) : null);
	const dirty = $derived(course ? wiEdited(app.whatIf[course.id]) : false);
	const wiOn = $derived(dirty || ovEdited(ov));
	const posted = $derived(course ? overrideOf(course, period) : null);
	const shownPosted = $derived(course && posted ? overrideOf(course, period, app.whatIf[course.id], ov) : null);
	// a what-if is computed from the assignments, so it's measured against the calculated grade, not the teacher's
	const actual = $derived(posted && !shownPosted ? posted.calculated : (base?.percent ?? null));
	// from the shown whole percents, so the delta always matches the two numbers on screen
	const delta = $derived(view?.percent != null && actual != null ? shownGrade(view.percent)! - shownGrade(actual)! : null);
	const said = $derived(wiOn && view ? `What-if grade ${fmtGrade(view.percent)}, actual ${fmtGrade(base?.percent)}` : '');
	let confirmReset = $state(false);
	let noAsk = $state(false);
	const NOASK_KEY = 'skylight:reset-noask';
	const askReset = (): boolean => {
		try {
			return localStorage.getItem(NOASK_KEY) !== '1';
		} catch {
			return true;
		}
	};
	function resetAll() {
		confirmReset = false;
		if (noAsk) {
			try {
				localStorage.setItem(NOASK_KEY, '1');
			} catch {
				/* blocked; asks again next time */
			}
		}
		if (course) app.resetWhatIf(course.id);
	}
	function startReset() {
		if (!askReset()) return resetAll();
		noAsk = false;
		confirmReset = true;
	}
	function outside(node: HTMLElement) {
		const off = (e: Event) => {
			// the control renders in both the desktop and phone layouts, a click in either copy is inside
			if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target instanceof Element && e.target.closest('.rswrap'))) confirmReset = false;
		};
		document.addEventListener('pointerdown', off, true);
		document.addEventListener('keydown', off);
		return { destroy: () => (document.removeEventListener('pointerdown', off, true), document.removeEventListener('keydown', off)) };
	}
	const focusNow = (node: HTMLElement) => node.focus();
	// same seed as the Incog total, so the decoy letter, line and percent all tell one story
	const decoyOn = $derived(app.decoys !== false);
	const dseed = $derived(`${courseId}|${period}|total`);
	const dpct = $derived(decoyPct(dseed));
	const rule = $derived(PLANO_PERIOD_RULES.derived.find((d) => d.id === period) ?? null);
	// a nine weeks view offers its own semester's exam, so the what-if isn't hidden behind the period picker
	const semRule = $derived(rule?.exam ? rule : (PLANO_PERIOD_RULES.derived.find((d) => d.exam && d.average.includes(period)) ?? null));
	const leaves = (id: string): string[] => PLANO_PERIOD_RULES.derived.find((d) => d.id === id)?.average.flatMap(leaves) ?? [id];
	function joinedHistory(wi: Parameters<typeof periodView>[2]): HistoryPoint[] {
		if (!course) return [];
		return leaves(period)
			.flatMap((p) => periodView(course, p, wi).history)
			.sort((a, b) => a.date.localeCompare(b.date));
	}
	const hist = $derived(editable ? (view?.history ?? []) : joinedHistory(course ? app.whatIf[course.id] : {}));
	const baseHist = $derived(editable ? (base?.history ?? []) : joinedHistory({}));
	const dhist = $derived(decoyOn ? decoyHistory(dseed, hist.length ? hist : baseHist) : []);

	// as rollUpPeriods: graded terms split the average, an unscored exam doesn't count
	type Part = { id: string; label: string; weight: number | null; percent: number | null };
	const examId = $derived(semRule?.exam?.id ?? null);
	const examOv = $derived(examId && course ? (app.overall[course.id]?.[examId] ?? null) : null);
	const examSky = $derived(examId && course ? (course.grid[examId]?.percent ?? null) : null);
	const examVal = $derived(examOv ?? examSky);
	const parts = $derived.by<Part[]>(() => {
		if (!course || !rule) return [];
		const avg = rule.average.map((id) => ({ id, label: periodLabel(id), percent: courseGrade(course, id, app.whatIf[course.id], ov) }));
		const share = rule.exam && examVal != null ? 1 - rule.exam.weight : 1;
		const n = avg.filter((a) => a.percent != null).length;
		const out: Part[] = avg.map((a) => ({ ...a, weight: a.percent != null ? (share / n) * 100 : null }));
		if (rule.exam) out.push({ id: rule.exam.id, label: 'Semester exam', weight: examVal != null ? rule.exam.weight * 100 : null, percent: examVal });
		return out;
	});
	function setExam(p: number | null) {
		if (!course || !examId) return;
		trackFeature('exam-wi');
		app.setOverall(course.id, examId, p);
	}
	const nwAvg = $derived.by(() => {
		if (!course || !semRule) return null;
		const vals = semRule.average.map((id) => courseGrade(course, id, app.whatIf[course.id], app.overall[course.id])).filter((v): v is number => v != null);
		return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
	});
	const semPct = $derived(course && semRule ? courseGrade(course, semRule.id, app.whatIf[course.id], app.overall[course.id]) : null);
	const cands = $derived([...new Set([100, 99, 98, ...CFG.scale.map((b) => b.min).filter((m) => m > 0)])].sort((a, b) => b - a));
	const examOpts = $derived.by(() => {
		if (!semRule?.exam || nwAvg == null) return [];
		const w = semRule.exam.weight;
		return cands.map((t) => ({ t, pts: basePoints(t, CFG), r: neededExamFor(nwAvg, w, t) }));
	});
	const reach = $derived(examOpts.filter((o) => o.r.status === 'reachable'));
	let examPick = $state<number | null>(null);
	const examTarget = $derived(examPick ?? reach[0]?.t ?? (examOpts.at(-1)?.r.status === 'already-met' ? cands[0] : cands.at(-1)) ?? 90);
	const needEx = $derived(semRule?.exam && examSky == null && nwAvg != null ? neededExamFor(nwAvg, semRule.exam.weight, examTarget) : null);
	const needKey = $derived(needEx ? `${needEx.status}|${needEx.status === 'reachable' ? needEx.exam : needEx.status === 'unreachable' ? needEx.best : ''}|${examTarget}` : '');
	const xdrop = $derived(!!semRule?.exam && (editable || needEx != null));

	type Pane = 'summary' | 'exam' | 'gpa';
	const PANES: readonly Pane[] = ['summary', 'exam', 'gpa'];
	const OPEN_KEY = 'skylight:detail-open';
	function readOpen(): Set<Pane> {
		try {
			const v = sessionStorage.getItem(OPEN_KEY);
			if (v != null) return new Set((JSON.parse(v) as string[]).filter((k): k is Pane => PANES.includes(k as Pane)));
		} catch {
			/* blocked or not JSON */
		}
		return new Set(['summary']);
	}
	let opened = $state<ReadonlySet<Pane>>(readOpen());
	function flip(k: Pane, id: string) {
		const next = new Set(opened);
		if (!next.delete(k)) next.add(k);
		opened = next;
		try {
			sessionStorage.setItem(OPEN_KEY, JSON.stringify([...next]));
		} catch {
			/* blocked; the panels still remember until the popup closes */
		}
		loosen(ms(300));
		if (next.has(k)) setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' }), ms(320));
	}
	let gpaPop = $state(false);
	function gpaOutside(node: HTMLElement) {
		const off = (e: Event) => {
			if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target instanceof Element && e.target.closest('.gpwrap'))) gpaPop = false;
		};
		document.addEventListener('pointerdown', off, true);
		document.addEventListener('keydown', off);
		return { destroy: () => (document.removeEventListener('pointerdown', off, true), document.removeEventListener('keydown', off)) };
	}
	function reveal(node: Element) {
		const s = slide(node, { duration: ms(300), easing: cubicOut });
		return { ...s, css: (t: number, u: number) => `${s.css?.(t, u) ?? ''};opacity: ${t}` };
	}
	let flashN = $state(0);
	let lastSem: number | null | undefined;
	$effect(() => {
		const v = semPct;
		if (lastSem !== undefined && v !== lastSem) flashN = untrack(() => flashN) + 1;
		lastSem = v;
	});
	// placed from the target, not aria-checked, so it never reads a stale attribute
	function pillAt(node: HTMLElement, o: { t: number; n: number }) {
		let cur = o.t;
		const btn = () => node.querySelector<HTMLElement>(`[data-t="${cur}"]`);
		const place = () => {
			const b = btn();
			node.style.setProperty('--px', `${b?.offsetLeft ?? 0}px`);
			node.style.setProperty('--pw', `${b?.offsetWidth ?? 0}px`);
			node.style.setProperty('--po', b ? '1' : '0');
		};
		const show = () => {
			place();
			const b = btn();
			if (b) node.scrollTo({ left: b.offsetLeft - (node.clientWidth - b.offsetWidth) / 2, behavior: reducedMotion() ? 'auto' : 'smooth' });
		};
		place();
		requestAnimationFrame(show);
		const ro = new ResizeObserver(place);
		ro.observe(node);
		return {
			// the option list can change in the same update, so measure after it renders
			update: (next: { t: number; n: number }) => {
				cur = next.t;
				place();
				requestAnimationFrame(show);
			},
			destroy: () => ro.disconnect()
		};
	}

	// row enter/leave: the row slides on its own while everything laid out after it springs by its height;
	// table rows can't collapse their height, so a leaving row stays in flow and the rows below ride up over it
	// until it is removed, then the held offsets drop in the same task and layout takes over
	const SPRING = 'cubic-bezier(0.3, 1.5, 0.5, 1)';
	const FLOW = 'tr, .mstack > *, .msec > *, .mbody > *, .mitem';
	const SLIDE_MS = 280;
	const held = new WeakMap<Element, Animation[]>();
	// outermost matches only, a group that moves already carries its rows
	function followers(node: HTMLElement): HTMLElement[] {
		const root = node.closest('table, .mstack');
		if (!root) return [];
		const out: HTMLElement[] = [];
		for (const el of root.querySelectorAll<HTMLElement>(FLOW)) {
			if (node.contains(el) || !(node.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
			if (!out.some((o) => o.contains(el))) out.push(el);
		}
		return out;
	}
	// height plus the flex gap it brings along, 0 for the copy hidden by the desktop/mobile switch
	function shift(node: HTMLElement): number {
		if (!node.offsetHeight) return 0;
		const p = node.parentElement;
		const gap = p && p.childElementCount > 1 ? parseFloat(getComputedStyle(p).rowGap) || 0 : 0;
		return node.offsetHeight + gap;
	}
	// transforms are composite add so a row that is both leaving and riding up under another leaving row gets both
	function rowIn(node: HTMLElement) {
		const d = ms(560);
		const h = d ? shift(node) : 0;
		if (!h) return { duration: 0 };
		node.animate([{ transform: 'translateX(-48px)' }, { transform: 'none' }], { duration: ms(460), delay: ms(100), easing: SPRING, fill: 'backwards', composite: 'add' });
		node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms(260), delay: ms(100), easing: 'ease-out', fill: 'backwards' });
		for (const el of followers(node)) el.animate([{ transform: `translateY(${-h}px)` }, { transform: 'none' }], { duration: ms(520), easing: SPRING, composite: 'add' });
		return { duration: d };
	}
	function rowOut(node: HTMLElement) {
		const d = ms(560);
		const h = d ? shift(node) : 0;
		if (!h) return { duration: 0 };
		node.animate([{ transform: 'none' }, { transform: 'translateX(-56px)' }], { duration: ms(280), easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)', fill: 'forwards', composite: 'add' });
		node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms(240), easing: 'ease-in', fill: 'forwards' });
		held.set(
			node,
			followers(node).map((el) =>
				el.animate([{ transform: 'none' }, { transform: `translateY(${-h}px)` }], { duration: ms(460), delay: ms(100), easing: SPRING, fill: 'forwards', composite: 'add' })
			)
		);
		return { duration: d };
	}
	// runs when svelte actually drops the node, after every outro in its block is done
	function settle(node: HTMLElement) {
		return {
			destroy: () => {
				for (const a of held.get(node) ?? []) a.cancel();
				held.delete(node);
			}
		};
	}

	type Row = { item: SnapshotAssignment; original: SnapshotAssignment | null; deleted: boolean; edited: boolean };
	const rows = $derived.by<Row[]>(() => {
		if (!source) return [];
		const out: Row[] = source.assignments.map((orig) => {
			const e = wi?.edits?.[orig.id];
			return {
				original: orig,
				item: { ...orig, ...(e?.earned !== undefined ? { earned: e.earned } : {}), ...(e?.possible !== undefined ? { possible: e.possible } : {}) },
				deleted: !!wi?.deleted?.includes(orig.id),
				edited: !!e
			};
		});
		for (const a of wi?.added ?? []) out.push({ item: a, original: null, deleted: false, edited: true });
		return out;
	});
	// read-only, the item stands in as its own original
	const tableRows = $derived<Row[]>(editable ? rows : (view?.items ?? []).map((a) => ({ item: a, original: a, deleted: false, edited: false })));

	// semester has no weight table of its own, borrows the order from the nine-weeks under it
	const wTable = $derived(source?.weights ?? Object.values(course?.periods ?? {}).find((p) => p.weights?.length)?.weights ?? []);
	type Group<T> = { category: string; weight: number | null; percent: number | null; items: T[] };
	function groupByCategory<T>(items: readonly T[], cat: (t: T) => string, due: (t: T) => string | null): Group<T>[] {
		const weightOf = new Map(wTable.map((w) => [w.category, w.weight]));
		const stats = new Map((view?.term?.categories ?? []).map((c) => [c.category, c]));
		const buckets = new Map<string, T[]>();
		for (const it of items) {
			const list = buckets.get(cat(it));
			if (list) list.push(it);
			else buckets.set(cat(it), [it]);
		}
		// undated (hypothetical) items sort as newest so an added row lands at the top of its group
		const newestFirst = (a: T, b: T) => (due(b) ?? '9999').localeCompare(due(a) ?? '9999');
		return [...buckets]
			.map(([category, list]) => ({
				category,
				weight: weightOf.get(category) ?? null,
				percent: stats.get(category)?.percent ?? null,
				items: [...list].sort(newestFirst)
			}))
			.sort((a, b) => (b.weight ?? -1) - (a.weight ?? -1) || a.category.localeCompare(b.category));
	}
	const groups = $derived(groupByCategory(tableRows, (r) => r.item.category, (r) => r.item.dueDate));
	// majors and minors read as two separate blocks, anything else (rare) trails after them
	type Section = { key: string; title: string | null; weight: number | null; percent: number | null; seed: string; count: number; groups: Group<Row>[] };
	const SECTIONS: ReadonlyArray<{ key: string; title: string }> = [
		{ key: 'major', title: 'Major grades' },
		{ key: 'minor', title: 'Minor grades' },
		{ key: 'other', title: 'Other' }
	];
	const sectionOf = (cat: string) => (/major/i.test(cat) ? 'major' : /minor/i.test(cat) ? 'minor' : 'other');
	const sections = $derived.by<Section[]>(() => {
		const out: Section[] = [];
		for (const s of SECTIONS) {
			const gs = groups.filter((g) => sectionOf(g.category) === s.key);
			if (!gs.length) continue;
			const ws = gs.map((g) => g.weight).filter((w) => w != null);
			const scored = gs.filter((g) => g.percent != null && g.weight);
			const totW = scored.reduce((a, g) => a + g.weight!, 0);
			out.push({
				key: s.key,
				title: s.title,
				weight: ws.length ? ws.reduce((a, w) => a + w, 0) : null,
				percent: gs.length === 1 ? gs[0]!.percent : totW ? scored.reduce((a, g) => a + g.percent! * g.weight!, 0) / totW : null,
				seed: gs.length === 1 ? `${courseId}|${period}|${gs[0]!.category}` : `${courseId}|${period}|sec:${s.key}`,
				count: gs.reduce((n, g) => n + g.items.length, 0),
				groups: gs
			});
		}
		if (out.length === 1 && out[0]!.key === 'other') out[0]!.title = null;
		return out;
	});
	const smeta = (s: Section) => [s.weight != null ? `${round(s.weight, 1)}% of grade` : '', plural(s.count)].filter(Boolean).join(' · ');
	const plural = (n: number) => `${n} assignment${n === 1 ? '' : 's'}`;
	const gmeta = (g: Group<Row>) => [g.weight != null ? `${round(g.weight, 1)}% of grade` : '', plural(g.items.length)].filter(Boolean).join(' · ');

	const pctOf = (a: SnapshotAssignment) => (a.earned != null && a.possible ? (a.earned / a.possible) * 100 : null);

	// shown as percent but the math runs on points: only earned moves, possible stays
	function setPct(it: SnapshotAssignment, p: number | null, hypothetical = false) {
		if (!course) return;
		if (hypothetical) {
			app.editHypothetical(course.id, period, it.id, p == null ? null : round((p / 100) * (it.possible || 100), 4));
			return;
		}
		if (p == null) {
			app.editScore(course.id, period, it.id, 'earned', null);
			return;
		}
		const possible = it.possible || 100;
		if (!it.possible) app.editScore(course.id, period, it.id, 'possible', possible);
		app.editScore(course.id, period, it.id, 'earned', round((p / 100) * possible, 4));
	}

	let whatIfMode = $state(false);
	let popup = $state<'hypo' | 'need' | null>(null);
	let openSec = $state<string | null>(null);
	const uid = `cd-${++seq}`;
	// an activity link lands on a row, so its section opens instead of hiding it
	function arrivedSec(): string | null {
		if (picked != null || !highlightSet) return null;
		const r = tableRows.find((r) => r.original && highlightSet.has(r.original.id));
		return r ? sectionOf(r.item.category) : null;
	}
	function toggle(key: string) {
		openSec = openSec === key ? null : key;
		loosen(ms(SLIDE_MS));
	}
	$effect(() => {
		void courseId;
		void period;
		whatIfMode = false;
		confirmReset = false;
		popup = null;
		examPick = null;
		openSec = untrack(arrivedSec);
	});

	// gpa value of the shown grade from core's tables, the share is its slice of the plain mean
	const LEVELS: Record<string, string> = { ap: 'AP', honors: 'Honors', regular: 'Regular' };
	const gp = $derived.by(() => {
		const pct = view?.percent;
		if (!course || pct == null || !app.snapshot) return null;
		if (!countsInGpa(course, CFG)) return { counted: false as const };
		const lvl = CFG.classify(course.name);
		const base = basePoints(pct, CFG);
		const pts = weightedPoints(course.name, pct, CFG);
		const n = app.snapshot.courses.filter((c) => countsInGpa(c, CFG) && courseGrade(c, period, app.whatIf[c.id], editable ? undefined : app.overall[c.id]) != null).length;
		return { counted: true as const, level: LEVELS[lvl] ?? 'Regular', base, bonus: pts - base, pts, n, share: n ? pts / n : null };
	});

	const categories = $derived(source?.weights?.map((w) => w.category) ?? [...new Set(source?.assignments.map((a) => a.category) ?? [])]);
	let newName = $state('Hypothetical');
	let newCat = $state('');
	let newPct = $state<number | null>(null);
	let newPossible = $state<number | null>(100);
	function add() {
		if (!course || newPct == null || !newPossible || !newCat) return;
		app.addHypothetical(course.id, period, { name: newName || 'Hypothetical', category: newCat, dueDate: null, earned: round((newPct / 100) * newPossible, 4), possible: newPossible });
		newPct = null;
		const key = sectionOf(newCat);
		if (openSec === key) return;
		openSec = key;
		loosen(ms(SLIDE_MS));
	}

	let target = $state(90);
	let needCat = $state('');
	let needPossible = $state(100);
	$effect(() => {
		if (!categories.includes(newCat)) newCat = categories[0] ?? '';
		if (!categories.includes(needCat)) needCat = categories[0] ?? '';
	});
	const need = $derived(
		view && editable && needCat && needPossible > 0
			? neededScore(view.items, source?.weights ?? null, { category: needCat, possible: needPossible, target })
			: null
	);

	const tip = $derived(view && editable && !app.incognito ? improveTip(view.items, source?.weights ?? null) : null);

	let removing = $state(false);
	function remove() {
		const name = prettyCourse(course?.name ?? '');
		const id = courseId;
		removing = false;
		showToast(`${name} hidden.`, 'ok', { life: 6000, action: { label: 'Undo', run: () => app.restoreCourse(id) } });
		if (embedded && history.length > 1) history.back();
		else void gotoApp(location.hostname, '/app');
		// hiding right away would flash "course not found" before the page leaves
		setTimeout(() => app.hideCourse(id), ms(350));
	}
	const empty = $derived(!!view && view.percent == null && view.items.length === 0);
	const emptyMsg = $derived.by(() => {
		const label = periodName(period);
		if (!editable) return `${label[0]!.toUpperCase()}${label.slice(1)} fills in once the nine weeks under it are graded.`;
		if (source) return 'Scores land here as your teacher enters them.';
		return 'Skyward has no gradebook for this class in that term yet.';
	});
</script>

<svelte:head><title>{course ? prettyCourse(course.name) : 'Course'} · Skylight</title></svelte:head>

{#if !course || !view}
	<p class="muted">Course not found. <a class="link" href="/app">Back to dashboard</a></p>
{:else}
<div class="cd" class:embedded>
	<i class="tfade" class:on={cues.past} aria-hidden="true"></i>
	<p class="vh" aria-live="polite">{said}</p>
	<header class:embedded>
		<div class="identity">
			{#if !embedded}<a class="back" href="/app"><Icon name="arrow" size={15} />Classes</a>{/if}
			<div class="titlerow">
				<h1>
					{prettyCourse(course.name)}
				</h1>
				{#if gp && !app.hideGpa}
					<span class="gpwrap">
						<button type="button" class="gpchip" data-ig class:incog={app.incognito} aria-expanded={gpaPop} aria-haspopup="dialog" aria-label="Class GPA {gp.counted ? gp.pts.toFixed(2) : 'not counted'}" onclick={() => (gpaPop = !gpaPop)}>
							<span class="faint">GPA</span><span class="num ib" class:gs={decoyOn}>{gp.counted ? gp.pts.toFixed(2) : '–'}</span>{#if wiOn}<em class="tag">what-if</em>{/if}
							<span class="gchev" class:open={gpaPop}><Icon name="back" size={12} /></span>
						</button>
						{#if gpaPop}
							<div class="card gpapop" role="dialog" aria-label="Class GPA" data-ig class:incog={app.incognito} use:gpaOutside transition:scale={{ start: 0.92, duration: ms(200), easing: backOut }}>
								{@render gpaBody()}
							</div>
						{/if}
					</span>
				{/if}
			</div>
			{#if course.teacher}<p class="muted sub">{course.teacher}</p>{/if}
		</div>
		<PeriodSelect value={period} onchange={pick} />
	</header>

	{#snippet improve()}
		{#if tip}
			<p class="tip small" transition:slide={{ duration: ms(200) }}>
				<strong>{tip.category}</strong> is taking the most off this grade, about {round(tip.lost, 1)} points.
				{#if tip.score != null}You'd need {tip.score}% or better on your next {tip.category} assignment to reach {tip.target}%.{/if}
			</p>
		{/if}
	{/snippet}

	{#snippet postedNote(o: TeacherOverride)}
		<p class="posted small"><em class="tag">Adjusted by teacher</em> <span class="muted">{overrideNote(o)}.</span> <span class="faint">Your GPA uses the posted grade.</span></p>
	{/snippet}

	{#snippet gpaBody()}
			{#if gp?.counted}
				<div class="gpmain">
					<span class="num gpbig ib" class:gs={decoyOn}>{gp.pts.toFixed(2)}</span>
					<span class="faint small">weighted points</span>
					<span class="tag lvl">{gp.level}</span>
				</div>
				<div class="gprows small">
					<span class="muted">Base points</span><span class="num r ib" class:gs={decoyOn}>{gp.base.toFixed(2)}</span>
					<span class="muted">{gp.level} bonus</span><span class="num r">{gp.bonus ? `+${gp.bonus.toFixed(2)}` : '–'}</span>
					{#if gp.share != null}
						<span class="muted">Adds to {periodLabel(period)} GPA</span><span class="num r ib" class:gs={decoyOn}>{gp.share.toFixed(2)}</span>
					{/if}
				</div>
				{#if gp.n > 1}<p class="faint small gpnote">One of {gp.n} classes averaged into the GPA.</p>{/if}
			{:else}
				<p class="muted small gpnote">This class isn't counted in your GPA.</p>
			{/if}
		{/snippet}


		{#snippet resetCtl()}
			<span class="rswrap">
				<button class="btn" type="button" aria-expanded={confirmReset} aria-haspopup="dialog" transition:fly={{ x: 16, duration: ms(260), easing: cubicOut }} onclick={() => (confirmReset ? (confirmReset = false) : startReset())}><Icon name="reset" size={14} />Reset</button>
				{#if confirmReset}
					<div class="card rspop" role="dialog" aria-label="Reset what-ifs" use:outside transition:scale={{ start: 0.92, duration: ms(220), easing: backOut }}>
						<p class="small">Clear what-ifs in every grading period?</p>
						<label class="small muted rsno"><input type="checkbox" bind:checked={noAsk} />Don't ask again</label>
						<div class="rsbtns">
							<button class="btn" type="button" use:focusNow onclick={() => (confirmReset = false)}>Cancel</button>
							<button class="btn rmgo" type="button" onclick={resetAll}>Reset</button>
						</div>
					</div>
				{/if}
			</span>
		{/snippet}

		{#snippet examIn()}
			<span class="exin">
				<Incog seed="{courseId}|{examId}" has={examVal != null} boxed><PctInput label="Semester exam percent" value={examVal} color={gradeColor(examVal)} onchange={setExam} /></Incog>
				{#if examOv != null}
					<button class="xb exrst" type="button" title="Revert to actual" aria-label="Revert semester exam to actual" onclick={() => setExam(null)}><Icon name="reset" size={14} /></button>
				{/if}
			</span>
		{/snippet}

		{#snippet examDrop()}
			{#if xdrop && semRule}
				<div class="card xdrop" data-ig class:incog={app.incognito} style:--xt={ms(1)}>
					<button type="button" class="xhead" aria-expanded={opened.has('exam')} aria-controls="{uid}-exam" onclick={() => flip('exam', `${uid}-exam`)}>
						<span class="xhtitle">{periodLabel(semRule.id)} exam{#if examOv != null}<em class="tag">what-if</em>{/if}</span>
						{@render examChipVal()}
						<span class="chev xchev" class:open={opened.has('exam')}><Icon name="back" size={16} /></span>
					</button>
					{#if opened.has('exam')}
						<div class="xpanel" id="{uid}-exam" transition:reveal>
							{@render examBody()}
						</div>
					{/if}
				</div>
			{/if}
		{/snippet}

		{#snippet examChipVal()}
			{#if examVal != null}
				<span class="num xhval" style:color={gradeColor(examVal)}><Incog seed="{courseId}|{examId}">{fmtPct(examVal)}</Incog></span>
			{:else}
				<span class="faint small xhval">what if?</span>
			{/if}
		{/snippet}

		{#snippet examBody()}
			{#if editable && semRule}
				<div class="xrow" style:--i={0}>
					<span>Exam score</span>
					{@render examIn()}
				</div>
				<p class="small muted xsemline" style:--i={1}>
					{periodLabel(semRule.id)} grade
					<strong class="num xsem" style:color={gradeColor(semPct)}>
						{#key flashN}{#if flashN}<i class="xfl" style:--gc={gradeColor(semPct)} aria-hidden="true"></i>{/if}{/key}
						<Incog seed="{courseId}|{semRule.id}|total" dp={GRADE_DP} has={semPct != null}><CountUp value={shownGrade(semPct)} decimals={GRADE_DP} suffix="%" id="sem:{courseId}:{semRule.id}" /></Incog>
					</strong>
				</p>
			{/if}
			{@render examNeed(editable ? 2 : 0)}
		{/snippet}

		{#snippet examNeed(i: number)}
			{#if needEx}
				<div class="xneed" style:--i={i} transition:slide={{ duration: ms(200), easing: cubicOut }}>
					<h3 class="xh">What do I need on the exam?</h3>
					<div class="xtg">
						{#if reach.length}
							<div class="xseg" role="radiogroup" aria-label="Target semester grade" use:pillAt={{ t: examTarget, n: reach.length }}>
								{#each reach as o (o.t)}
									<button type="button" role="radio" data-t={o.t} aria-checked={examTarget === o.t} aria-label="{o.t}%, {o.pts.toFixed(1)} GPA points" onclick={() => { examPick = o.t; trackFeature('exam-need'); }}>{o.t}<span class="faint">{o.pts.toFixed(1)}</span></button>
								{/each}
							</div>
						{/if}
						<PctInput label="Target semester grade percent" value={examTarget} onchange={(p) => { if (p != null) examPick = p; trackFeature('exam-need'); }} />
					</div>
					<p class="xres small" aria-live="polite">
						{#key needKey}
							<span class="xresin" in:fly={{ y: 8, duration: ms(240), delay: ms(60), easing: cubicOut }} out:fade={{ duration: ms(120) }}>
								{#if needEx.status === 'reachable'}
									You need <strong class="num ib">{needEx.exam}%</strong> on the exam for a {round(examTarget, 2)}% semester.
								{:else if needEx.status === 'already-met'}
									You'll stay at or above {round(examTarget, 2)}% for the semester even with a zero on the exam.
								{:else}
									{round(examTarget, 2)}% is out of reach. A 100 on the exam gets you to <span class="num ib">{needEx.best}%</span>.
								{/if}
							</span>
						{/key}
					</p>
					{#if needEx.status === 'reachable'}
						<button class="btn xuse" type="button" disabled={examOv === needEx.exam} onclick={() => needEx.status === 'reachable' && setExam(needEx.exam)} in:scale={{ start: 0.8, duration: ms(300), easing: backOut }} out:fade={{ duration: ms(120) }}>Try {needEx.exam}% on the exam</button>
					{/if}
				</div>
			{/if}
		{/snippet}

		{#snippet toolButtons()}
			{#if editable}
				<div class="tbtns">
					<button class="btn" type="button" onclick={() => (popup = 'hypo')}><Icon name="plus" size={16} />Add a hypothetical</button>
					<button class="btn" type="button" onclick={() => (popup = 'need')}><Icon name="gpa" size={16} />What do I need?</button>
				</div>
			{/if}
		{/snippet}

		<!-- old and new pane share one grid cell so they overlap instead of stacking, height is held by the reserve -->
		<div
			class="stage"
			use:hold
			use:swipe
			style:min-height={reserve ? `${reserve}px` : null}
			style:transform={swipeX ? `translateX(${swipeX}px)` : null}
			style:transition={!swipeLive && swipeBack ? `transform ${ms(420)}ms cubic-bezier(0.3, 1.5, 0.5, 1)` : null}
		>
			{#key period}
			<div class="pane" in:enter={{ dir, from: swipeFrom }} out:leave={{ dir, from: swipeFrom }}>
			{#if empty}
				<div class="card blank">
					<h2>No grades in {periodName(period)} yet.</h2>
					<p class="muted">{emptyMsg}</p>
				</div>
			{:else}
		<div class="cols desktop-only">
		<div class="icol stagger">
			<div class="card overview" data-ig class:incog={app.incognito}>
				<div class="ohead">
					<!-- letter swaps to the decoy's letter the same way the chart and percent do -->
					<strong class="cig lt" class:gs={decoyOn} class:has={decoyOn && view.percent != null} style:color={gradeColor(view.percent)}>
						<span class="rv">{letter(view.percent)}</span>
						{#if decoyOn && view.percent != null}<span class="dc" aria-hidden="true" style:color={gradeColor(dpct)}>{letter(dpct)}</span>{/if}
					</strong>
					<span class="num grade" style:color={gradeColor(view.percent)}>
						<Incog seed="{courseId}|{period}|total" dp={GRADE_DP} has={view.percent != null}><CountUp value={shownGrade(view.percent)} decimals={GRADE_DP} suffix="%" /></Incog>
					</span>
					{#if wiOn && delta}
						<span class="delta num ib" class:gs={decoyOn} class:up={delta > 0}>{fmtDelta(delta)} vs. actual</span>
					{/if}
					<span class="faint small per">{periodLabel(period)}</span>
					{#if shownPosted && !app.incognito}{@render postedNote(shownPosted)}{/if}
				</div>
				{#if hist.length || baseHist.length}
					<!-- real and decoy charts share one box like Incog, the decoy follows the real dates so the axis doesn't jump -->
					<div class="cig ochart" class:gs={decoyOn} class:has={decoyOn}>
						<div class="rv"><GradeChart points={hist} baseline={dirty ? baseHist : null} /></div>
						{#if decoyOn}
							<div class="dc" aria-hidden="true" inert><GradeChart points={dhist} /></div>
						{/if}
					</div>
				{:else}
					<p class="muted nochart">No graded assignments yet.</p>
				{/if}
			</div>
			<div class="card pnl summary" data-ig class:incog={app.incognito}>
				{#if view.term}
					<table>
						<thead><tr><th>Category</th><th class="r">Grade</th><th class="r">Counts</th></tr></thead>
						<tbody>
							{#each view.term.categories as c (c.category)}
								<tr>
									<td>{c.category}</td>
									<td class="r num" style:color={gradeColor(c.percent)}><Incog seed="{courseId}|{period}|{c.category}" has={c.percent != null}>{fmtPct(c.percent)}</Incog></td>
									<td class="r num">{c.adjustedWeight == null ? '–' : `${round(c.adjustedWeight, 1)}%`}</td>
								</tr>
							{/each}
							<tr class="total"><td>Total</td><td class="r num"><Incog seed="{courseId}|{period}|total" dp={GRADE_DP} has={view.percent != null}>{fmtGrade(view.percent)}</Incog></td><td class="r num">100%</td></tr>
						</tbody>
					</table>
					{#if view.term.unweightedCategories.length}
						<p class="faint small">Not in the weight table, ignored: {view.term.unweightedCategories.join(', ')}</p>
					{/if}
					{@render improve()}
				{:else}
					<table>
						<thead><tr><th>Term</th><th class="r">Grade</th><th class="r">Counts</th></tr></thead>
						<tbody>
							{#each parts as pt (pt.id)}
								{#if pt.id === examId}
									<tr class="exrow" class:edited={examOv != null}>
										<td>{pt.label}{#if examOv != null}<em class="tag">what-if</em>{/if}</td>
										<td class="r">{@render examIn()}</td>
										<td class="r num">{pt.weight == null ? '–' : `${round(pt.weight, 1)}%`}</td>
									</tr>
								{:else}
									<tr>
										<td>{pt.label}</td>
										<td class="r num" style:color={gradeColor(pt.percent)}><Incog seed="{courseId}|{pt.id}|total" dp={GRADE_DP} has={pt.percent != null}>{fmtGrade(pt.percent)}</Incog></td>
										<td class="r num">{pt.weight == null ? '–' : `${round(pt.weight, 1)}%`}</td>
									</tr>
								{/if}
							{/each}
							<tr class="total"><td>Total</td><td class="r num"><Incog seed="{courseId}|{period}|total" dp={GRADE_DP} has={view.percent != null}>{fmtGrade(view.percent)}</Incog></td><td class="r num">100%</td></tr>
						</tbody>
					</table>
				{/if}
			</div>
			<div class="share">
				{#if xdrop && semRule}
					<div class="card pnl xcard" data-ig class:incog={app.incognito} style:--xt={ms(1)}>
						<h2 class="gph">{periodLabel(semRule.id)} exam{#if examOv != null}<em class="tag">what-if</em>{/if}</h2>
						{@render examBody()}
					</div>
				{/if}
			</div>
		</div>

		<div class="card list">
			<div class="ahead">
				<h2>Assignments</h2>
				<div class="aacts">
					<!-- slides in from the toggle's side -->
					{#if dirty}{@render resetCtl()}{/if}
					{#if editable}<Toggle checked={whatIfMode} label="Try different scores" onchange={(v) => (whatIfMode = v)} />{/if}
				</div>
			</div>

			<div class="ascroll" class:fdt={lcues.past} class:fdb={lcues.more} bind:this={listEl}>
			<table class="at" class:split={sections.length > 1}>
				<!-- widths only, the column titles are gone but the fixed layout still needs them from somewhere -->
				<colgroup><col /><col class="cdue" /><col class="cpct" /><col class="cact" /></colgroup>
				<thead class="vh"><tr><th scope="col">Assignment</th><th scope="col">Due</th><th scope="col">Score</th><th scope="col">Actions</th></tr></thead>
				{#each sections as sec, si (sec.key)}
					{#if si > 0}
						<tbody class="secdiv" aria-hidden="true"><tr><td colspan="4"></td></tr></tbody>
					{/if}
				{#each sec.groups as g (g.category)}
					<tbody class="group" data-sec={sec.key} in:rowIn out:rowOut use:settle>
						<tr class="grp" data-ig class:incog={app.incognito}>
							<th scope="rowgroup" colspan="2">
								<span class="gname">{g.category}</span>
								<span class="gmeta faint">{gmeta(g)}</span>
							</th>
							<td class="r num gpct" style:color={gradeColor(g.percent)}><Incog seed="{courseId}|{period}|{g.category}" has={g.percent != null}>{fmtPct(g.percent)}</Incog></td>
							<td></td>
						</tr>
						{#each g.items as r (r.item.id)}
							{@const pct = pctOf(r.item)}
							{@const on = editable && (whatIfMode || !r.original)}
							<tr in:rowIn out:rowOut use:settle data-assignment-id={r.original?.id} data-ig class:incog={app.incognito} class:deleted={r.deleted} class:edited={r.edited && editable} class:hyp={!r.original} class:nocount={r.item.noCount} class:pulsing={pulsing(r.original?.id)} onanimationend={(e) => pulseEnd(e, r.original?.id)}>
								<td class="nm">{r.item.name}{#if !r.original}<em class="tag">added</em>{/if}{#if r.item.dropped}<em class="tag" title="Your teacher dropped this score in Skyward, so it is not part of your grade.">dropped</em>{:else if r.item.noCount}<em class="tag" title="This is marked No Count in Skyward, so it is not part of your grade.">no count</em>{/if}{#if r.item.missing}<em class="tag miss">Missing</em>{/if}</td>
								<td class="muted num">{fmtDate(r.item.dueDate)}</td>
								<td class="r pc">
									<span class="pcw" class:on>
										<Incog seed="{courseId}|{r.item.id}" has={pct != null} boxed={on} off={r.deleted || r.item.noCount}><PctInput ghost={!on} label="{r.item.name} percent" value={pct} color={gradeColor(pct)} disabled={r.deleted || r.item.noCount} onchange={(p) => setPct(r.item, p, !r.original)} /></Incog>
										<button class="xb" type="button" tabindex={on ? 0 : -1} aria-hidden={!on} title={r.original ? (r.deleted ? 'Restore' : 'Exclude from grade') : 'Remove'} aria-label="{r.original ? (r.deleted ? 'Restore' : 'Exclude from grade') : 'Remove'} {r.item.name}" onclick={() => (r.original ? app.toggleDelete(course.id, period, r.item.id) : app.removeHypothetical(course.id, period, r.item.id))}>
											<Icon name={r.deleted ? 'plus' : 'x'} size={14} />
										</button>
									</span>
								</td>
								<td class="r acts">
									{#if r.edited && editable && whatIfMode && r.original}
										<button class="ico" title="Revert to actual" aria-label="Revert {r.item.name} to actual" onclick={() => app.revertEdit(course.id, period, r.item.id)}><Icon name="reset" size={16} /></button>
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				{/each}
				{/each}
			</table>
			{#if tableRows.length === 0}<p class="muted">No assignments in this grading period.</p>{/if}
			{#if !editable}<p class="faint small hint">Pick a grading period above to edit scores and run what-ifs.</p>{/if}
			</div>
			{@render toolButtons()}
		</div>
		</div>

		<!-- mobile: no chart, percent only, summary below the assignments -->
		<div class="mobile-only mstack stagger">
			<!-- the toggle sits left of the grade on the same row, saves a whole card of height -->
			<div class="mheadline">
				{#if editable}<Toggle checked={whatIfMode} label="Try different scores" onchange={(v) => (whatIfMode = v)} />{/if}
				<span class="mgrade" data-ig class:incog={app.incognito}>
					<span class="num mpct" style:color={gradeColor(view.percent)}
						><Incog seed="{courseId}|{period}|total" dp={GRADE_DP} has={view.percent != null}><CountUp value={shownGrade(view.percent)} decimals={GRADE_DP} suffix="%" /></Incog></span
					>
					{#if wiOn && delta}
						<span class="num mdelta ib" class:gs={decoyOn} class:up={delta > 0}>{fmtDelta(delta)} vs. actual</span
						>
					{/if}
				</span>
			</div>
			{#if shownPosted && !app.incognito}<div class="mposted">{@render postedNote(shownPosted)}</div>{/if}

			{#if editable}
				{#if dirty}
					<div class="card mhypo" data-ig class:incog={app.incognito}>
						<span class="muted small">Hypothetical grade</span>
						<div class="mhyporow">
							<span class="num" style:color={gradeColor(view.percent)}><Incog seed="{courseId}|{period}|total" dp={GRADE_DP} has={view.percent != null}>{fmtGrade(view.percent)}</Incog></span>
							{@render resetCtl()}
						</div>
					</div>
				{/if}
			{/if}

			{#each sections as sec, si (sec.key)}
			{@const acc = !!sec.title}
			{@const open = openSec === sec.key}
			<div class="msec" class:divided={si > 0} class:acc>
			{#if acc}
				<button type="button" class="mhead" data-ig class:incog={app.incognito} aria-expanded={open} aria-controls="{uid}-{period}-{sec.key}" onclick={() => toggle(sec.key)}>
					<span class="mhtxt">
						<span class="mhtitle">{sec.title}</span>
						<span class="faint small">{smeta(sec)}</span>
					</span>
					<span class="num mhpct" style:color={gradeColor(sec.percent)}><Incog seed={sec.seed} has={sec.percent != null}>{fmtPct(sec.percent)}</Incog></span>
					<span class="chev" class:open><Icon name="back" size={16} /></span>
				</button>
			{/if}
			{#if !acc || open}
			<div class="mbody" id={acc ? `${uid}-${period}-${sec.key}` : null} transition:slide={{ duration: ms(SLIDE_MS), easing: cubicOut }}>
			{#each sec.groups as g (g.category)}
				<div class="mgroup" in:rowIn out:rowOut use:settle>
					<div class="mgrouphead">
						<span class="gname">{g.category}</span>
						<span class="gmeta faint">{gmeta(g)}</span>
					</div>
					<div class="mitems">
						{#each g.items as r (r.item.id)}
							{@const pct = pctOf(r.item)}
							{@const was = r.original ? pctOf(r.original) : null}
							<div
								class="card mitem"
								in:rowIn
								out:rowOut
								use:settle
								data-assignment-id={r.original?.id}
								data-ig
								class:incog={app.incognito}
								class:deleted={r.deleted}
								class:edited={r.edited && editable && !!r.original}
								class:hyp={!r.original}
								class:pulsing={pulsing(r.original?.id)}
								onanimationend={(e) => pulseEnd(e, r.original?.id)}
							>
								<div class="mitemname">
									<span
										>{r.item.name}{#if !r.original}<em class="tag">added</em>{/if}{#if r.item.dropped}<em
												class="tag"
												title="Your teacher dropped this score in Skyward, so it is not part of your grade."
												>dropped</em
											>{:else if r.item.noCount}<em
												class="tag"
												title="This is marked No Count in Skyward, so it is not part of your grade."
												>no count</em
											>{/if}{#if r.item.missing}<em class="tag miss">Missing</em>{/if}</span
									>
									<span class="faint small"
										>{fmtDate(r.item.dueDate)}{#if r.edited && editable && r.original && !r.deleted}<span class="mwas"
												>, was <Incog seed="{courseId}|{r.item.id}|was" has={was != null}>{fmtPct(was)}</Incog></span
											>{/if}</span
									>
								</div>
								{#if editable && (whatIfMode || !r.original) && !r.deleted && !r.item.noCount}
									<Incog seed="{courseId}|{r.item.id}" has={pct != null} boxed><PctInput label="{r.item.name} percent" value={pct} color={gradeColor(pct)} onchange={(p) => setPct(r.item, p, !r.original)} /></Incog>
								{:else}
									<div class="num mitemstatic" style:color={gradeColor(pct)}><Incog seed="{courseId}|{r.item.id}" has={pct != null}>{fmtPct(pct)}</Incog></div>
								{/if}
								{#if editable && whatIfMode && r.original && r.edited}
									<button class="xb mx" type="button" title="Revert to actual" aria-label="Revert {r.item.name} to actual" onclick={() => app.revertEdit(course.id, period, r.item.id)}><Icon name="reset" size={16} /></button>
								{/if}
								{#if editable && whatIfMode && r.original && !r.item.noCount}
									<button class="xb mx" type="button" title={r.deleted ? 'Restore' : 'Exclude from grade'} aria-label="{r.deleted ? 'Restore' : 'Exclude from grade'} {r.item.name}" onclick={() => app.toggleDelete(course.id, period, r.item.id)}><Icon name={r.deleted ? 'plus' : 'x'} size={16} /></button>
								{:else if editable && !r.original}
									<button class="xb mx" type="button" title="Remove" aria-label="Remove {r.item.name}" onclick={() => app.removeHypothetical(course.id, period, r.item.id)}><Icon name="x" size={16} /></button>
								{/if}
							</div>
						{/each}
					</div>
				</div>
			{/each}
			</div>
			{/if}
			</div>
			{/each}
			{#if tableRows.length === 0}<p class="muted">No assignments in this grading period.</p>{/if}

			<div class="msummary">
				<h2 class="small">Summary{#if wiOn}<em class="tag">what-if</em>{/if}</h2>
				<div class="card" data-ig class:incog={app.incognito}>
					{#if view.term}
						{#each view.term.categories as c (c.category)}
							<div class="msumrow">
								<span class="mname">{c.category}</span>
								<span class="num mgrade" style:color={gradeColor(c.percent)}><Incog seed="{courseId}|{period}|{c.category}" has={c.percent != null}>{fmtPct(c.percent)}</Incog></span>
								<span class="num faint mcounts">{c.adjustedWeight == null ? '–' : `${round(c.adjustedWeight, 1)}%`}</span>
							</div>
						{/each}
						<div class="msumrow total">
							<span class="mname">Total</span>
							<span class="num mgrade" style:color={gradeColor(view.percent)}><Incog seed="{courseId}|{period}|total" dp={GRADE_DP} has={view.percent != null}>{fmtGrade(view.percent)}</Incog></span>
							<span class="num faint mcounts">100%</span>
						</div>
						{@render improve()}
					{:else}
						{#each parts as pt (pt.id)}
							{#if pt.id === examId}
								<div class="msumrow mexam" class:edited={examOv != null}>
									<span class="mname">{pt.label}{#if examOv != null}<em class="tag">what-if</em>{/if}</span>
									{@render examIn()}
									<span class="num faint mcounts">{pt.weight == null ? '–' : `${round(pt.weight, 1)}%`}</span>
								</div>
							{:else}
								<div class="msumrow">
									<span class="mname">{pt.label}</span>
									<span class="num mgrade" style:color={gradeColor(pt.percent)}><Incog seed="{courseId}|{pt.id}|total" dp={GRADE_DP} has={pt.percent != null}>{fmtGrade(pt.percent)}</Incog></span>
									<span class="num faint mcounts">{pt.weight == null ? '–' : `${round(pt.weight, 1)}%`}</span>
								</div>
							{/if}
						{/each}
						<div class="msumrow total">
							<span class="mname">Total</span>
							<span class="num mgrade" style:color={gradeColor(view.percent)}><Incog seed="{courseId}|{period}|total" dp={GRADE_DP} has={view.percent != null}>{fmtGrade(view.percent)}</Incog></span>
							<span class="num faint mcounts">100%</span>
						</div>
					{/if}
				</div>
				{@render examDrop()}
			</div>
			{@render toolButtons()}
		</div>
			{/if}
			</div>
			{/key}
		</div>

		{#if !app.demo}
			<div class="rm">
				{#if removing}
					<div class="rmask" role="group" aria-label="Remove class" in:slide={{ duration: ms(260), easing: cubicOut }} out:slide={{ duration: ms(200), easing: cubicOut }}>
						<p class="small muted">Hide this class everywhere in Skylight? You can restore it in Settings.</p>
						<div class="rmbtns">
							<button type="button" class="btn" onclick={() => (removing = false)}>Cancel</button>
							<button type="button" class="btn rmgo" onclick={remove}>Remove</button>
						</div>
					</div>
				{:else}
					<button type="button" class="rmbtn" onclick={() => (removing = true)} in:fade={{ duration: ms(180), delay: ms(120) }} out:fade={{ duration: ms(100) }}>Remove class</button>
				{/if}
			</div>
		{/if}

		{#if empty}
			<!-- the tool buttons are gone with the pane, so no popups either -->
		{:else if popup === 'hypo'}
			<ToolPopup title="Add a hypothetical" onclose={() => (popup = null)}>
				<form class="tform" onsubmit={(e) => { e.preventDefault(); add(); popup = null; }}>
					<label>Name<input type="text" bind:value={newName} /></label>
					<label>Category
						<Select bind:value={newCat} options={categories} label="Category" />
					</label>
					<div class="two">
						<label>Percent<input type="number" min="0" step="any" bind:value={newPct} /></label>
						<label>Worth (points)<input type="number" min="1" step="any" bind:value={newPossible} /></label>
					</div>
					<button class="btn primary" type="submit" disabled={newPct == null || !newPossible}><Icon name="plus" size={16} />Add</button>
				</form>
			</ToolPopup>
		{:else if popup === 'need'}
			<ToolPopup title="What do I need?" onclose={() => (popup = null)}>
				<div class="tform">
					<label>Target %<input type="number" min="0" max="200" step="0.1" bind:value={target} oninput={() => trackFeature('solver')} /></label>
					<label>On a new
						<Select bind:value={needCat} options={categories} label="Category" />
					</label>
					<label>Worth (points)<input type="number" min="1" step="1" bind:value={needPossible} oninput={() => trackFeature('solver')} /></label>
					<div aria-live="polite">
					{#if need}
						<p class="result">
							{#if need.status === 'already-met'}
								You'd stay at or above {target}% even with a zero.
							{:else if need.status === 'reachable'}
								You need at least <strong class="num">{round((need.earned / needPossible) * 100, 1)}%</strong> on it.
							{:else}
								{target}% isn't reachable with a single {needPossible}-point {needCat} assignment.
							{/if}
						</p>
					{/if}
					</div>
				</div>
			</ToolPopup>
		{/if}
</div>
{/if}

<style>
	.xrow { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
	header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 16px; }
	.identity { min-width: 0; }
	.back { display: inline-flex; align-items: center; gap: 6px; margin-bottom: 8px; color: var(--text-2); font-size: var(--fs-sm); }
	.back :global(svg) { transform: rotate(180deg); }
	@media (hover: hover) { .back:hover { color: var(--text); } }
	header.embedded { margin-bottom: 12px; }
	.titlerow { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
	.gpwrap { position: relative; display: inline-flex; }
	.gpchip { display: inline-flex; align-items: center; gap: 6px; padding: 4px 8px 4px 10px; border: 1px solid var(--border); border-radius: 999px; background: var(--surface); color: var(--text); font: inherit; font-size: var(--fs-sm); font-weight: 600; cursor: pointer; transition: border-color 0.2s ease; }
	@media (hover: hover) { .gpchip:hover { border-color: var(--text-3); } }
	.gpchip:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
	.gpchip .tag { margin: 0; }
	.gchev { display: grid; color: var(--text-3); transform: rotate(-90deg); transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1); }
	.gchev.open { transform: rotate(90deg); }
	.gpapop { position: absolute; top: calc(100% + 8px); left: 0; z-index: 20; width: 260px; padding: 12px 14px; display: flex; flex-direction: column; gap: 6px; box-shadow: var(--shadow); transform-origin: top left; }
	:global(:root[data-motion='reduce']) .gchev { transition: none; }
	h1 { min-width: 0; }
	.sub { margin: 4px 0 0; font-size: var(--fs-sm); }
	.link { text-decoration: underline; }
	.small { font-size: var(--fs-sm); }
	.stage { display: grid; }
	.pane { grid-area: 1 / 1; min-width: 0; }
	.cols { display: grid; grid-template-columns: clamp(300px, 34%, 360px) minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); gap: 16px; flex: 1 1 auto; min-height: 0; }
	.list { display: flex; flex-direction: column; min-height: 0; padding-bottom: 14px; }
	.ascroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; margin: 0 -10px; padding: 0 10px; }
	/* a mask, not an overlay, so the fade matches the card in every theme and over the dopamine video */
	.ascroll {
		-webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 var(--fd-t), #000 calc(100% - var(--fd-b)), transparent 100%);
		mask-image: linear-gradient(to bottom, transparent 0, #000 var(--fd-t), #000 calc(100% - var(--fd-b)), transparent 100%);
		transition: --fd-t 0.2s ease, --fd-b 0.2s ease;
	}
	.ascroll.fdt { --fd-t: 28px; }
	.ascroll.fdb { --fd-b: 28px; }
	:global(:root[data-motion='reduce']) .ascroll { transition: none; }
	.list .tbtns { flex: none; margin-top: 10px; padding-top: 12px; border-top: 1px solid var(--border); }
	.icol { display: flex; flex-direction: column; gap: 10px; min-width: 0; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
	.icol > * { flex: none; }
	/* exam and class gpa split what's left under the summary, opening the gpa details takes height from the exam card */
	/* natural height, the column itself scrolls if a long panel ever doesn't fit */
	.icol > .share { display: flex; flex-direction: column; gap: 10px; }
	.xcard { gap: 4px; padding: 8px 10px; font-size: var(--fs-sm); }
	.xcard .gph { font-size: var(--fs-sm); }
	.xcard .xh { font-size: var(--fs-sm); }
	.xcard .xseg button { font-size: var(--fs-sm); padding: 2px 7px; }
	.xcard :global(input) { padding: 3px 6px; font-size: var(--fs-sm); }
	.xcard .xneed { gap: 4px; margin-top: 2px; padding-top: 6px; }
	.xcard .xres { font-size: var(--fs-sm); line-height: 1.4; }
	.xcard .xuse { padding: 3px 10px; font-size: var(--fs-sm); }
	.xcard .xseg button { flex-direction: row; align-items: baseline; gap: 4px; }
	/* figures sit beside the chart, the chart keeps its aspect so a narrower box is a shorter one */
	.overview { display: grid; grid-template-columns: 84px minmax(0, 1fr); align-items: center; gap: 10px; padding: 12px 14px 10px 16px; }
	.ochart { min-width: 0; }
	/* no decoy here (gpa points, delta), so grayscale hides the colour while decoys are on */
	.ib { transition: filter 0.4s cubic-bezier(0.3, 0.7, 0.3, 1); }
	:global([data-ig].incog:not(:hover):not(:focus-within)) .ib { filter: blur(var(--ig-blur, 7px)); }
	:global([data-ig].incog:not(:hover):not(:focus-within)) .ib.gs { filter: blur(var(--ig-blur, 7px)) grayscale(1); }
	/* letter and chart swap to fakes like Incog swaps numbers, blurred too; grayscale only when there's no decoy */
	.cig { position: relative; transition: filter 0.4s cubic-bezier(0.3, 0.7, 0.3, 1); }
	.cig.lt.has { display: grid; }
	.cig.lt.has > * { grid-area: 1 / 1; }
	.cig.lt .dc { position: static; display: flex; align-items: center; white-space: nowrap; }
	.cig .rv, .cig .dc { transition: opacity 0.32s ease; }
	.cig .dc { position: absolute; inset: 0; opacity: 0; pointer-events: none; }
	:global([data-ig].incog:not(:hover):not(:focus-within)) .cig { filter: blur(var(--ig-blur, 7px)); }
	:global([data-ig].incog:not(:hover):not(:focus-within)) .cig.gs { filter: blur(var(--ig-blur, 7px)) grayscale(1); }
	:global([data-ig].incog:not(:hover):not(:focus-within)) .cig.has { filter: blur(4px); }
	:global([data-ig].incog:not(:hover):not(:focus-within)) .cig.has .rv { opacity: 0; }
	:global([data-ig].incog:not(:hover):not(:focus-within)) .cig.has .dc { opacity: 1; }
	:global([data-ig].incog:not(:hover):not(:focus-within)) .cig.lt.has { filter: blur(var(--ig-blur, 7px)); }
	:global(:root[data-motion='reduce']) .cig, :global(:root[data-motion='reduce']) .cig .rv, :global(:root[data-motion='reduce']) .cig .dc { transition: none; }
	.ohead { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; min-width: 0; }
	.ohead strong { font-size: var(--fs-xl); line-height: 1; }
	.ohead .grade { font-size: var(--fs-lg); font-weight: 600; line-height: 1.1; }
	.per { line-height: 1.25; }
	.posted { margin: 4px 0 0; line-height: 1.4; }
	.posted .tag { margin: 0 4px 0 0; }
	.mposted { padding: 0 2px; }
	.mposted .posted { margin: 0; }
	.delta { font-size: var(--fs-sm); line-height: 1.25; color: var(--bad); }
	.delta.up { color: var(--good); }
	.nochart { margin: 0; min-height: 90px; display: flex; align-items: center; }
	.pnl { display: flex; flex-direction: column; gap: 10px; padding: 12px 14px; }
	.pnl > * { animation: xrise calc(var(--xt, 1) * 260ms) cubic-bezier(0.2, 0.7, 0.2, 1) both; animation-delay: calc(var(--xt, 1) * (60ms + var(--i, 0) * 45ms)); }
	.pnl > p { margin: 0; }
	.pnl > .xneed:first-child { margin-top: 0; padding-top: 0; border-top: 0; }
	.pnl.summary { gap: 6px; }
	.summary td, .summary th { padding: 5px 6px; }
	.summary th { padding-top: 0; }
	.total td { font-weight: 600; }
	.tip { margin: 4px 0 0; padding-top: 8px; border-top: 1px solid var(--border); color: var(--text-2); line-height: 1.45; }
	.tip strong { color: var(--text); font-weight: 600; }
	.exin { display: inline-flex; align-items: center; justify-content: flex-end; gap: 4px; }
	.summary .exin :global(input) { width: 64px; padding: 3px 6px; }
	.xb.exrst { opacity: 1; pointer-events: auto; }
	.xneed { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--border); }
	.xh { margin: 0; font-size: var(--fs-sm); font-weight: 600; }
	.xtg { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 8px; }
	/* the option count varies by class, so it scrolls sideways, padded so focus rings aren't clipped */
	.xseg { position: relative; display: flex; gap: 4px; padding: 3px; margin: -3px; overflow-x: auto; scrollbar-width: none; overscroll-behavior-x: contain; }
	.xseg::-webkit-scrollbar { display: none; }
	.xseg::before {
		content: '';
		position: absolute;
		top: 3px;
		bottom: 3px;
		left: 0;
		width: var(--pw, 0);
		border-radius: 999px;
		background: var(--accent);
		opacity: var(--po, 0);
		transform: translateX(var(--px, 0));
		transition: transform calc(var(--xt, 1) * 340ms) cubic-bezier(0.34, 1.56, 0.64, 1), width calc(var(--xt, 1) * 340ms) cubic-bezier(0.34, 1.56, 0.64, 1), opacity calc(var(--xt, 1) * 150ms) ease;
	}
	.xseg button {
		display: inline-flex;
		flex: none;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		padding: 3px 9px;
		line-height: 1.15;
		border-radius: 999px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text-2);
		font: inherit;
		font-size: var(--fs-sm);
		font-weight: 600;
		cursor: pointer;
		position: relative;
		z-index: 1;
		transition: color 0.2s ease, border-color 0.2s ease, background-color 0.2s ease;
	}
	.xseg button .faint { font-weight: 400; font-size: var(--fs-sm); }
	.xseg button[aria-checked='true'] { background: transparent; border-color: var(--accent); color: var(--accent-text); }
	.xseg button[aria-checked='true'] .faint { color: inherit; opacity: 0.7; }
	@media (hover: hover) { .xseg button:hover { border-color: var(--text-3); } }
	.xseg button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
	:global(:root[data-motion='reduce']) .xseg button { transition: none; }
	.xres { display: grid; margin: 0; color: var(--text-2); line-height: 1.45; }
	.xresin { grid-area: 1 / 1; }
	.xres strong { color: var(--text); font-weight: 600; }
	.xuse { align-self: flex-start; padding: 5px 12px; font-size: var(--fs-sm); }
	.xdrop { padding: 0; }
	.msummary .xdrop { margin-top: 10px; }
	.xhead { display: flex; align-items: center; gap: 10px; width: 100%; padding: 12px 14px 12px 18px; background: none; border: 0; border-radius: var(--radius); color: var(--text); font: inherit; text-align: left; cursor: pointer; }
	.xhead:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
	.xhtitle { flex: 1 1 auto; min-width: 0; font-weight: 600; letter-spacing: var(--ls-md); }
	.xhval { font-weight: 700; }
	.chev.xchev { transition: transform calc(var(--xt, 1) * 340ms) cubic-bezier(0.34, 1.56, 0.64, 1), color 0.2s ease; }
	@media (hover: hover) { .xhead:hover .xchev { color: var(--text); } }
	.xpanel { display: flex; flex-direction: column; gap: 10px; padding: 0 18px 16px; }
	.xpanel > * { animation: xrise calc(var(--xt, 1) * 260ms) cubic-bezier(0.2, 0.7, 0.2, 1) both; animation-delay: calc(var(--xt, 1) * (60ms + var(--i, 0) * 45ms)); }
	@keyframes xrise { from { opacity: 0; transform: translateY(6px); } }
	.xpanel .xneed { margin-top: 2px; }
	.xpanel > .xneed:first-child { margin-top: 0; padding-top: 0; border-top: 0; }
	.xsemline { margin: 0; }
	.xsem { position: relative; isolation: isolate; display: inline-block; padding: 1px 5px; border-radius: var(--radius-sm); transition: color calc(var(--xt, 1) * 300ms) ease; }
	.xfl { position: absolute; inset: 0; z-index: -1; border-radius: inherit; background: color-mix(in srgb, var(--gc) 30%, transparent); opacity: 0; animation: xflash calc(var(--xt, 1) * 650ms) ease-out; }
	@keyframes xflash { 15% { opacity: 1; } }
	.blank { text-align: center; padding: 40px 20px; }
	.blank h2 { margin: 0 0 6px; font-size: var(--fs-md); }
	.blank p { margin: 0; }
	.tbtns { display: flex; flex-wrap: wrap; gap: 6px; }
	.tbtns .btn { flex: 1 1 auto; padding: 6px 10px; font-size: var(--fs-sm); white-space: nowrap; }
	/* tight, this is a third card in a column that already has the summary and tools */
	.gph { margin: 0; font-size: var(--fs-base); }
	.lvl { margin-left: auto; }
	.gpmain { display: flex; align-items: baseline; gap: 6px; }
	.gpbig { font-size: var(--fs-lg); font-weight: 700; line-height: 1; }
	/* label and value share one grid so the numbers line up in a column */
	.gprows { display: grid; grid-template-columns: 1fr auto; gap: 3px 12px; }
	.gpnote { margin: 0; }
	/* both states share one cell so the swap overlaps instead of stacking */
	.rm { display: grid; justify-items: center; margin-top: 28px; padding-top: 16px; border-top: 1px solid var(--border); }
	.rm > * { grid-area: 1 / 1; }
	.rmbtn { background: none; border: 0; padding: 6px 10px; cursor: pointer; font: inherit; font-size: var(--fs-sm); color: var(--text-3); transition: color 0.2s ease; }
	@media (hover: hover) { .rmbtn:hover { color: var(--bad); } }
	.rmbtn:focus-visible { outline: 2px solid var(--bad); outline-offset: 2px; border-radius: var(--radius-sm); }
	.rmask { display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center; }
	.rmask p { margin: 0; }
	.rmbtns { display: flex; gap: 8px; }
	.rmgo { color: var(--bad); border-color: color-mix(in srgb, var(--bad) 45%, var(--border)); }
	.tform { display: flex; flex-direction: column; gap: 12px; }
	.tform label { display: flex; flex-direction: column; gap: 4px; font-size: var(--fs-sm); color: var(--text-2); }
	.tform .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
	.tform .btn { align-self: flex-end; }
	.result { margin: 0; }
	.aacts { display: flex; align-items: center; gap: 12px; }
	/* compact so the header row isn't taller than the toggle alone */
	.aacts .btn { padding: 3px 10px; gap: 6px; font-size: var(--fs-sm); line-height: 1.3; }
	.ahead { min-height: 34px; }
	.ahead { display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; }
	/* the card padding is the bottom gap, a margin here doubled it */
	.hint { margin: 4px 0 0; }

	/* fixed columns so percent inputs line up down the card */
	.at { table-layout: fixed; }
	.at col.cdue { width: 96px; }
	.at col.cpct { width: 120px; }
	.at col.cact { width: 40px; }
	.at td { border-top: 0; border-bottom: 1px solid var(--border); padding: 7px 10px; }
	.at tbody.group tr:last-child td { border-bottom: 0; }
	.nm { overflow-wrap: anywhere; }
	.pc { white-space: nowrap; }
	/* the category header is a label over its rows, not a band of its own */
	.at .grp > * { border-bottom: 1px solid var(--border); padding: 18px 10px 8px; }
	.at tbody.group:first-of-type .grp > * { padding-top: 6px; }
	.grp th { font-size: var(--fs-base); color: var(--text); letter-spacing: var(--ls-md); }
	.gname { font-weight: 600; }
	.gmeta { font-weight: 400; font-size: var(--fs-sm); letter-spacing: var(--ls-sm); margin-left: 10px; }
	.gpct { font-weight: 600; }
	.msec { display: flex; flex-direction: column; }
	.msec.divided { padding-top: 14px; border-top: 2px solid var(--border); }
	.mbody { display: flex; flex-direction: column; gap: 14px; }
	.msec.acc.divided { padding-top: 0; border-top: 0; }
	.msec.acc .mbody { padding: 12px 0 14px; }
	.mhead {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		padding: 12px 12px 12px 14px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		box-shadow: var(--shadow);
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
		transition: border-color 0.2s ease;
	}
	.mhead[aria-expanded='true'] { border-color: var(--text-3); }
	@media (hover: hover) { .mhead:hover { border-color: var(--text-3); } }
	.mhead:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
	:global(:root[data-motion='reduce']) .mhead { transition: none; }
	.tfade { display: none; }
	.mhtxt { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
	.mhtitle { font-weight: 600; letter-spacing: var(--ls-md); }
	.mhpct { flex: none; font-weight: 700; }
	.chev { display: grid; place-items: center; flex: none; width: 28px; height: 28px; border-radius: 999px; background: var(--surface); border: 1px solid var(--border); color: var(--text-2); transform: rotate(-90deg); transition: transform 0.3s cubic-bezier(0.3, 1.4, 0.5, 1); }
	.chev.open { transform: rotate(90deg); }
	:global(:root[data-motion='reduce']) .chev { transition: none; }
	.secdiv td { padding: 0; border-top: 0; border-bottom: 2px solid var(--border); height: 12px; }
	/* same hover as the grades table rows: flat --surface-2 tint, accent bar slides in on the left */
	.at tbody.group tr:not(.grp) td { transition: background-color 0.18s ease, border-color 0.18s ease; }
	/* nothing on hover while the arrival pulse runs, it animates the same background and edge */
	.at tbody.group tr:not(.grp):not(.pulsing):hover td { background: var(--surface-2); border-bottom-color: transparent; }
	.at tbody.group tr:not(.grp):not(.pulsing):hover td:first-child { border-top-left-radius: 8px; border-bottom-left-radius: 8px; }
	.at tbody.group tr:not(.grp):not(.pulsing):hover td:last-child { border-top-right-radius: 8px; border-bottom-right-radius: 8px; }
	/* bar opens from the middle with a little overshoot */
	.at tbody.group tr:not(.grp) td:first-child { position: relative; }
	.at tbody.group tr:not(.grp) td:first-child::before { content: ''; position: absolute; left: 2px; top: 8px; bottom: 8px; width: 3px; border-radius: 3px; background: var(--accent); opacity: 0; transform: scaleY(0.35); transition: opacity 0.2s ease, transform 0.25s cubic-bezier(0.3, 1.4, 0.5, 1); }
	.at tbody.group tr:not(.grp):not(.pulsing):hover td:first-child::before { opacity: 1; transform: scaleY(1); }
	/* plain text until what-if is on, the x starts off the cell edge so the row height never changes */
	.pcw { display: inline-flex; align-items: center; gap: 4px; transform: translateX(24px); transition: transform 0.7s cubic-bezier(0.3, 2.4, 0.5, 1); }
	.pcw.on { transform: none; }
	.pcw :global(input) { padding: 2px 8px; }
	.xb { display: grid; place-items: center; width: 20px; height: 20px; padding: 0; background: none; border: 0; border-radius: var(--radius-sm); color: var(--text-3); cursor: pointer; opacity: 0; pointer-events: none; transition: opacity 0.2s ease, color 0.2s ease; }
	.pcw.on .xb { opacity: 1; pointer-events: auto; transition: opacity 0.25s ease 0.3s, color 0.2s ease; }
	@media (hover: hover) { .xb:hover { color: var(--text); background: var(--surface-2); } }
	tr.edited td:first-child { box-shadow: inset 2px 0 0 var(--text-3); }
	/* not a real grade, so a dashed ring instead of the solid row hover */
	tr.hyp { outline: 1px dashed transparent; outline-offset: -1px; transition: outline-color 0.18s ease; }
	.at tbody.group tr:is(.hyp, .edited):not(.grp):not(.pulsing):hover td { border-radius: 0; }
	.at tbody.group tr.hyp:not(.grp):not(.pulsing):hover { outline-color: var(--text-3); }
	.at tbody.group tr.hyp:not(.grp):not(.pulsing):hover td { background: none; border-bottom-color: transparent; }
	.at tbody.group tr.hyp:not(.grp):not(.pulsing):hover td:first-child::before { opacity: 0; }
	tr.hyp:hover td:first-child { box-shadow: none; }
	tr.hyp:hover .tag { color: var(--text); }
	tr.nocount td:not(:first-child) { opacity: 0.5; }
	tr.deleted td { opacity: 0.45; text-decoration: line-through; }
	tr.deleted td.acts { text-decoration: none; opacity: 1; }
	/* the row an activity click arrived at pulses twice and then goes back to normal, it doesn't stay marked */
	/* held back a beat so the popup or scroll has landed before it starts */
	tr.pulsing td { animation: highlight-pulse 0.8s ease-in-out 0.55s; }
	tr.pulsing td:first-child { animation-name: highlight-pulse, highlight-edge; }
	@keyframes highlight-pulse {
		0%, 50%, 100% { background: transparent; }
		20%, 70% { background: color-mix(in srgb, var(--accent) 22%, transparent); }
	}
	@keyframes highlight-edge {
		0%, 50%, 100% { box-shadow: inset 0 0 0 var(--accent); }
		20%, 70% { box-shadow: inset 2px 0 0 var(--accent); }
	}
	.acts { white-space: nowrap; }
	.ico { background: none; border: 0; color: var(--text-3); cursor: pointer; padding: 4px; border-radius: var(--radius-sm); opacity: 0.6; transition: opacity 0.2s ease, color 0.2s ease; }
	tr:hover .ico, .ico:focus-visible { opacity: 1; }
	@media (hover: hover) { .ico:hover { color: var(--text); background: var(--surface-2); } }
	h2 .tag { vertical-align: 2px; font-weight: 500; }
	.vh { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
	.rswrap { position: relative; display: inline-flex; }
	.rspop {
		position: absolute;
		top: calc(100% + 8px);
		right: 0;
		z-index: 20;
		width: 240px;
		padding: 12px 14px;
		display: flex;
		flex-direction: column;
		gap: 10px;
		box-shadow: var(--shadow);
		transform-origin: top right;
	}
	.rspop p { margin: 0; }
	.rsno { display: flex; align-items: center; gap: 8px; cursor: pointer; }
	.rsbtns { display: flex; justify-content: flex-end; gap: 8px; }
	.mitem.edited { box-shadow: inset 2px 0 0 var(--text-3); }
	.mwas { white-space: nowrap; }
	.tag.miss { color: var(--bad); }
	.tag { font-style: normal; font-size: var(--fs-sm); margin-left: 8px; color: var(--text-3); }

	@media (min-width: 901px) {
		/* the route page gets the viewport minus the shell and main padding, the sheet body has a fixed height of its own */
		.cd { display: flex; flex-direction: column; height: max(480px, calc(100dvh - 80px)); }
		.cd.embedded { height: 100%; }
		.cd > header, .cd > .rm { flex: none; }
		.stage { flex: 1 1 auto; min-height: 0; grid-template-rows: minmax(0, 1fr); }
		.pane { display: flex; flex-direction: column; min-height: 0; }
		.rm { margin-top: 10px; padding-top: 6px; }
		.rmbtn { padding: 4px 10px; }
	}

	.mobile-only { display: none; }

	/* touch taps shouldn't flash a ring or highlight, keyboard focus-visible stays */
	@media (hover: none) {
		button, .per :global(button) { -webkit-tap-highlight-color: transparent; }
		button:focus:not(:focus-visible), .per :global(button:focus:not(:focus-visible)) { outline: none; box-shadow: none; }
	}

	/* mobile sheet, no display here: redeclaring it would beat .mobile-only by source order
	   and defeat the toggle */
	.mstack { flex-direction: column; gap: 14px; }
	.mheadline { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
	.mgrade { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; margin-left: auto; }
	.mpct { font-size: var(--fs-xl); font-weight: 700; line-height: 1; letter-spacing: -0.02em; }
	.mdelta { font-size: var(--fs-sm); font-weight: 700; color: var(--bad); }
	.mdelta.up { color: var(--good); }
	.mhypo { padding: 10px 14px; border-style: dashed; display: flex; flex-direction: column; gap: 8px; }
	.mhyporow { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
	.mgroup { display: flex; flex-direction: column; gap: 6px; }
	.mgrouphead { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
	.mitems { display: flex; flex-direction: column; gap: 6px; }
	.mitem { display: flex; align-items: center; gap: 10px; padding: 10px 12px; }
	.mitemname { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
	.mitemname > span:first-child { font-size: var(--fs-base); font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.mitem { transition: border-color 0.2s ease; }
	.mitem:not(.pulsing):hover { border-color: var(--text-3); }
	.mitem.hyp:not(.pulsing):hover { border-style: dashed; }
	.xb.mx { flex: none; width: 32px; height: 32px; opacity: 1; pointer-events: auto; }
	.mitemstatic { font-size: var(--fs-base); font-weight: 700; flex: none; }
	.mitem.deleted { opacity: 0.45; text-decoration: line-through; }
	.mitem.pulsing { animation: highlight-card 0.8s ease-in-out 0.55s; }
	@keyframes highlight-card {
		20%, 70% { background: color-mix(in srgb, var(--accent) 22%, transparent); border-color: var(--accent); }
	}
	.msummary h2 { margin: 0 0 8px; }
	.msumrow { display: flex; align-items: center; gap: 10px; padding: 9px 0; border-top: 1px solid var(--border); }
	.msumrow:first-child { border-top: 0; }
	.mname { flex: 1 1 auto; min-width: 0; font-size: var(--fs-base); }
	.msumrow.total .mname { font-weight: 700; }
	.mgrade { width: 52px; text-align: right; font-weight: 700; }
	.mcounts { width: 40px; text-align: right; }
	.mexam .mname { display: flex; flex-wrap: wrap; align-items: center; row-gap: 4px; }
	.mexam .exin { flex: none; }
	.msumrow.edited { box-shadow: inset 2px 0 0 var(--text-3); padding-left: 8px; }
	@media (max-width: 760px) {
		.xb.exrst { width: 32px; height: 32px; }
		.mexam :global(input), .xneed :global(input) { min-height: 40px; }
		.xtg { display: grid; grid-template-columns: minmax(0, 1fr) auto; }
		.xseg button { flex: 1; min-height: 40px; align-items: center; }
		.xuse { align-self: stretch; justify-content: center; min-height: 44px; }
	}

	@media (max-width: 760px) {
		/* zero height so it takes no room, the gradient hangs below it over the scrolling content */
		.tfade { display: block; position: sticky; top: 0; z-index: 3; height: 0; pointer-events: none; }
		.tfade::after { content: ''; position: absolute; left: -16px; right: -16px; top: -4px; height: 32px; background: linear-gradient(to bottom, var(--surface), color-mix(in srgb, var(--surface) 0%, transparent)); opacity: 0; transition: opacity 0.2s ease; }
		.tfade.on::after { opacity: 1; }
		:global(:root[data-motion='reduce']) .tfade::after { transition: none; }
	}

	@media (max-width: 900px) {
		.desktop-only { display: none; }
		.mobile-only { display: flex; }
	}
</style>
