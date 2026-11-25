<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script module lang="ts">
	let seq = 0;
</script>

<script lang="ts">
	// courseId is a prop, not read from page.params, so the sheet can stay open over any page
	import { untrack } from 'svelte';
	import { backOut, cubicOut } from 'svelte/easing';
	import { fade, fly, slide } from 'svelte/transition';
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
	import { GRADE_DP, courseGrade, fmtDate, fmtDelta, fmtGrade, fmtPct, isNineWeeks, latestPeriod, periodLabel, periodName, periodView, prettyCourse, selectablePeriods, wiEdited } from '$lib/derive';
	import { PLANO_PERIOD_RULES, basePoints, countsInGpa, improveTip, neededScore, round, weightedPoints, type HistoryPoint, type SnapshotAssignment } from '@skylight/core';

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
	// overflow comes off the hold, so reserved space can't be scrolled to
	let reserve = $state(0);
	let scEl = $state<HTMLElement | null>(null);
	const cues = scrollCues(() => scEl);
	let loose: ReturnType<typeof setTimeout> | null = null;
	let refit = () => {};
	function hold(node: HTMLElement) {
		const sc = scroller(node);
		scEl = sc;
		const fit = () => {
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
	const view = $derived(course ? periodView(course, period, app.whatIf[course.id]) : null);
	const base = $derived(course ? periodView(course, period, {}) : null);
	const dirty = $derived(course ? wiEdited(app.whatIf[course.id]) : false);
	// from the shown whole percents, so the delta always matches the two numbers on screen
	const delta = $derived(view?.percent != null && base?.percent != null ? round(view.percent, GRADE_DP) - round(base.percent, GRADE_DP) : null);
	const said = $derived(dirty && view ? `What-if grade ${fmtGrade(view.percent)}, actual ${fmtGrade(base?.percent)}` : '');
	let confirmReset = $state(false);
	function resetAll() {
		confirmReset = false;
		if (course) app.resetWhatIf(course.id);
	}
	const focusNow = (node: HTMLElement) => node.focus();
	// same seed as the Incog total, so the decoy letter, line and percent all tell one story
	const decoyOn = $derived(app.decoys !== false);
	const dseed = $derived(`${courseId}|${period}|total`);
	const dpct = $derived(decoyPct(dseed));
	const rule = $derived(PLANO_PERIOD_RULES.derived.find((d) => d.id === period) ?? null);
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
	const parts = $derived.by<Part[]>(() => {
		if (!course || !rule) return [];
		const avg = rule.average.map((id) => ({ id, label: periodLabel(id), percent: courseGrade(course, id, app.whatIf[course.id]) }));
		const exam = rule.exam ? (course.grid[rule.exam.id]?.percent ?? null) : null;
		const share = rule.exam && exam != null ? 1 - rule.exam.weight : 1;
		const n = avg.filter((a) => a.percent != null).length;
		const out: Part[] = avg.map((a) => ({ ...a, weight: a.percent != null ? (share / n) * 100 : null }));
		if (rule.exam && exam != null) out.push({ id: rule.exam.id, label: 'Semester exam', weight: rule.exam.weight * 100, percent: exam });
		return out;
	});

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
		const n = app.snapshot.courses.filter((c) => countsInGpa(c, CFG) && courseGrade(c, period, app.whatIf[c.id]) != null).length;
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
	<i class="tfade" class:on={cues.past} aria-hidden="true"></i>
	<p class="vh" aria-live="polite">{said}</p>
	<header class:embedded>
		<div class="identity">
			{#if !embedded}<a class="back" href="/app"><Icon name="arrow" size={15} />Classes</a>{/if}
			<div class="titlerow">
				<h1>
					{prettyCourse(course.name)}
				</h1>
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

	{#snippet gpaCard()}
			{#if gp && !app.hideGpa}
				<div class="card gpacard" data-ig class:incog={app.incognito}>
					<div class="gphead">
						<h2>Class GPA{#if dirty}<em class="tag">what-if</em>{/if}</h2>
						{#if gp.counted}<span class="tag lvl">{gp.level}</span>{/if}
					</div>
					{#if gp.counted}
						<div class="gpmain">
							<span class="num gpbig ib" class:gs={decoyOn}>{gp.pts.toFixed(2)}</span>
							<span class="faint small">weighted points</span>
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
						<p class="muted small">This class isn't counted in your GPA.</p>
					{/if}
				</div>
			{/if}
		{/snippet}

		{#snippet resetCtl()}
			{#if confirmReset}
				<span class="rsask" role="group" aria-label="Reset what-ifs">
					<span class="small muted">Clear what-ifs in every grading period?</span>
					<button class="btn" type="button" use:focusNow onclick={() => (confirmReset = false)}>Cancel</button>
					<button class="btn rmgo" type="button" onclick={resetAll}>Reset</button>
				</span>
			{:else}
				<button class="btn" type="button" transition:fly={{ x: 16, duration: ms(260), easing: cubicOut }} onclick={() => (confirmReset = true)}><Icon name="reset" size={14} />Reset</button>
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
		<div class="top stagger desktop-only">
			<div class="main">
			<div class="card overview" data-ig class:incog={app.incognito}>
				<div class="ohead">
					<!-- letter swaps to the decoy's letter the same way the chart and percent do -->
					<strong class="cig lt" class:gs={decoyOn} class:has={decoyOn && view.percent != null} style:color={gradeColor(view.percent)}>
						<span class="rv">{letter(view.percent)}</span>
						{#if decoyOn && view.percent != null}<span class="dc" aria-hidden="true" style:color={gradeColor(dpct)}>{letter(dpct)}</span>{/if}
					</strong>
					<span class="num grade" style:color={gradeColor(view.percent)}>
						<Incog seed="{courseId}|{period}|total" dp={GRADE_DP} has={view.percent != null}><CountUp value={view.percent} decimals={GRADE_DP} suffix="%" /></Incog>
					</span>
					{#if dirty && delta}
						<span class="delta num ib" class:gs={decoyOn} class:up={delta > 0}>{fmtDelta(delta)} vs. actual</span>
					{/if}
					<span class="faint small per">{periodLabel(period)}</span>
				</div>
				{#if hist.length || baseHist.length}
					<!-- real and decoy charts share one box like Incog, the decoy follows the real dates so the axis doesn't jump -->
					<div class="cig" class:gs={decoyOn} class:has={decoyOn}>
						<div class="rv"><GradeChart points={hist} baseline={dirty ? baseHist : null} /></div>
						{#if decoyOn}
							<div class="dc" aria-hidden="true" inert><GradeChart points={dhist} /></div>
						{/if}
					</div>
				{:else}
					<p class="muted nochart">No graded assignments yet.</p>
				{/if}
			</div>

			{@render toolButtons()}
			</div>

			<div class="side">
			<div class="card summary" data-ig class:incog={app.incognito}>
				<h2>Summary{#if dirty}<em class="tag">what-if</em>{/if}</h2>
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
								<tr>
									<td>{pt.label}</td>
									<td class="r num" style:color={gradeColor(pt.percent)}><Incog seed="{courseId}|{pt.id}|total" dp={GRADE_DP} has={pt.percent != null}>{fmtGrade(pt.percent)}</Incog></td>
									<td class="r num">{pt.weight == null ? '–' : `${round(pt.weight, 1)}%`}</td>
								</tr>
							{/each}
							<tr class="total"><td>Total</td><td class="r num"><Incog seed="{courseId}|{period}|total" dp={GRADE_DP} has={view.percent != null}>{fmtGrade(view.percent)}</Incog></td><td class="r num">100%</td></tr>
						</tbody>
					</table>
				{/if}
			</div>
			{@render gpaCard()}
			</div>
		</div>

		<div class="card desktop-only">
			<div class="ahead">
				<h2>Assignments</h2>
				<div class="aacts">
					<!-- slides in from the toggle's side -->
					{#if dirty}{@render resetCtl()}{/if}
					{#if editable}<Toggle checked={whatIfMode} label="Try different scores" onchange={(v) => (whatIfMode = v)} />{/if}
				</div>
			</div>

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
								<td class="nm">{r.item.name}{#if !r.original}<em class="tag">added</em>{/if}{#if r.item.noCount}<em class="tag" title="This is marked No Count or dropped in Skyward, so it is not part of your grade.">no count</em>{/if}{#if r.item.missing}<em class="tag miss">Missing</em>{/if}</td>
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

		<!-- mobile: no chart, percent only, summary below the assignments -->
		<div class="mobile-only mstack stagger">
			<!-- the toggle sits left of the grade on the same row, saves a whole card of height -->
			<div class="mheadline">
				{#if editable}<Toggle checked={whatIfMode} label="Try different scores" onchange={(v) => (whatIfMode = v)} />{/if}
				<span class="mgrade" data-ig class:incog={app.incognito}>
					<span class="num mpct" style:color={gradeColor(view.percent)}
						><Incog seed="{courseId}|{period}|total" dp={GRADE_DP} has={view.percent != null}><CountUp value={view.percent} decimals={GRADE_DP} suffix="%" /></Incog></span
					>
					{#if dirty && delta}
						<span class="num mdelta ib" class:gs={decoyOn} class:up={delta > 0}>{fmtDelta(delta)} vs. actual</span
						>
					{/if}
				</span>
			</div>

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
										>{r.item.name}{#if !r.original}<em class="tag">added</em>{/if}{#if r.item.noCount}<em
												class="tag"
												title="This is marked No Count or dropped in Skyward, so it is not part of your grade."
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
				<h2 class="small">Summary{#if dirty}<em class="tag">what-if</em>{/if}</h2>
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
							<div class="msumrow">
								<span class="mname">{pt.label}</span>
								<span class="num mgrade" style:color={gradeColor(pt.percent)}><Incog seed="{courseId}|{pt.id}|total" dp={GRADE_DP} has={pt.percent != null}>{fmtGrade(pt.percent)}</Incog></span>
								<span class="num faint mcounts">{pt.weight == null ? '–' : `${round(pt.weight, 1)}%`}</span>
							</div>
						{/each}
						<div class="msumrow total">
							<span class="mname">Total</span>
							<span class="num mgrade" style:color={gradeColor(view.percent)}><Incog seed="{courseId}|{period}|total" dp={GRADE_DP} has={view.percent != null}>{fmtGrade(view.percent)}</Incog></span>
							<span class="num faint mcounts">100%</span>
						</div>
					{/if}
				</div>
			</div>
			{@render gpaCard()}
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
{/if}

<style>
	header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 16px; }
	.identity { min-width: 0; }
	.back { display: inline-flex; align-items: center; gap: 6px; margin-bottom: 8px; color: var(--text-2); font-size: 0.82rem; }
	.back :global(svg) { transform: rotate(180deg); }
	@media (hover: hover) { .back:hover { color: var(--text); } }
	header.embedded { margin-bottom: 12px; }
	.titlerow { display: flex; align-items: center; gap: 10px; }
	h1 { min-width: 0; }
	.sub { margin: 4px 0 0; font-size: 0.85rem; }
	.link { text-decoration: underline; }
	.small { font-size: 0.8rem; }
	.stage { display: grid; }
	.pane { grid-area: 1 / 1; min-width: 0; }
	/* both columns stretch to the row, the last card soaks up the slack */
	.top { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 16px; margin-bottom: 16px; align-items: stretch; }
	.main { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
	.main > .overview { flex: 1; justify-content: center; }
	.side > :last-child { flex: 1; }
	.overview { display: flex; flex-direction: column; gap: 14px; }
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
	.ohead { display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap; }
	.ohead strong { font-size: 2.6rem; line-height: 1; }
	.ohead .grade { font-size: 1.4rem; font-weight: 600; }
	.per { margin-left: auto; }
	.delta { font-size: 0.8rem; color: var(--bad); }
	.delta.up { color: var(--good); }
	.nochart { margin: 0; min-height: 120px; display: flex; align-items: center; }
	.summary td, .summary th { padding: 7px 8px; }
	.total td { font-weight: 600; }
	.tip { margin: 10px 0 0; padding-top: 10px; border-top: 1px solid var(--border); color: var(--text-2); line-height: 1.45; }
	.tip strong { color: var(--text); font-weight: 600; }
	.blank { text-align: center; padding: 40px 20px; }
	.blank h2 { margin: 0 0 6px; font-size: 1.05rem; }
	.blank p { margin: 0; }
	.side { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
	.tbtns { display: flex; flex-wrap: wrap; gap: 6px; }
	.tbtns .btn { flex: 1 1 auto; padding: 6px 10px; font-size: 0.82rem; white-space: nowrap; }
	/* tight, this is a third card in a column that already has the summary and tools */
	.gpacard { padding: 12px 14px; display: flex; flex-direction: column; gap: 6px; }
	.gphead { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
	.gphead h2 { margin: 0; font-size: var(--fs-base); }
	.lvl { margin-left: 0; }
	.gpmain { display: flex; align-items: baseline; gap: 6px; }
	.gpbig { font-size: 1.3rem; font-weight: 700; line-height: 1; }
	/* label and value share one grid so the numbers line up in a column */
	.gprows { display: grid; grid-template-columns: 1fr auto; gap: 3px 12px; }
	.gpnote { margin: 0; }
	/* both states share one cell so the swap overlaps instead of stacking */
	.rm { display: grid; justify-items: center; margin-top: 28px; padding-top: 16px; border-top: 1px solid var(--border); }
	.rm > * { grid-area: 1 / 1; }
	.rmbtn { background: none; border: 0; padding: 6px 10px; cursor: pointer; font: inherit; font-size: var(--fs-sm); color: var(--text-3); transition: color 0.2s ease; }
	@media (hover: hover) { .rmbtn:hover { color: var(--bad); } }
	.rmbtn:focus-visible { outline: 2px solid var(--bad); outline-offset: 2px; border-radius: 6px; }
	.rmask { display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center; }
	.rmask p { margin: 0; }
	.rmbtns { display: flex; gap: 8px; }
	.rmgo { color: var(--bad); border-color: color-mix(in srgb, var(--bad) 45%, var(--border)); }
	.tform { display: flex; flex-direction: column; gap: 12px; }
	.tform label { display: flex; flex-direction: column; gap: 4px; font-size: 0.78rem; color: var(--text-2); }
	.tform .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
	.tform .btn { align-self: flex-end; }
	.result { margin: 0; }
	.aacts { display: flex; align-items: center; gap: 12px; }
	/* compact so the header row isn't taller than the toggle alone */
	.aacts .btn { padding: 3px 10px; gap: 6px; font-size: 0.85rem; line-height: 1.3; }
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
		border-radius: 12px;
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
	.xb { display: grid; place-items: center; width: 20px; height: 20px; padding: 0; background: none; border: 0; border-radius: 6px; color: var(--text-3); cursor: pointer; opacity: 0; pointer-events: none; transition: opacity 0.2s ease, color 0.2s ease; }
	.pcw.on .xb { opacity: 1; pointer-events: auto; transition: opacity 0.25s ease 0.3s, color 0.2s ease; }
	@media (hover: hover) { .xb:hover { color: var(--text); background: var(--surface-2); } }
	tr.edited td:first-child { box-shadow: inset 2px 0 0 var(--text-3); }
	/* not a real grade, so a dashed ring instead of the solid row hover */
	tr.hyp { outline: 1px dashed transparent; outline-offset: -1px; border-radius: 8px; transition: outline-color 0.18s ease; }
	.at tbody.group tr.hyp:not(.grp):not(.pulsing):hover { outline-color: var(--text-3); }
	.at tbody.group tr.hyp:not(.grp):not(.pulsing):hover td { background: none; border-bottom-color: transparent; }
	.at tbody.group tr.hyp:not(.grp):not(.pulsing):hover td:first-child::before { opacity: 0; }
	tr.hyp:hover td:first-child { box-shadow: none; }
	tr.hyp:hover .tag { color: var(--text); border-color: var(--text-3); }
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
	.ico { background: none; border: 0; color: var(--text-3); cursor: pointer; padding: 4px; border-radius: 6px; opacity: 0.6; transition: opacity 0.2s ease, color 0.2s ease; }
	tr:hover .ico, .ico:focus-visible { opacity: 1; }
	@media (hover: hover) { .ico:hover { color: var(--text); background: var(--surface-2); } }
	h2 .tag { vertical-align: 2px; font-weight: 500; }
	.vh { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
	.rsask { display: inline-flex; align-items: center; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
	.mitem.edited { box-shadow: inset 2px 0 0 var(--text-3); }
	.mwas { white-space: nowrap; }
	.tag.miss { color: var(--bad); border-color: var(--bad); background: transparent; }
	.tag { font-style: normal; font-size: 0.7rem; margin-left: 8px; padding: 2px 7px; border-radius: 999px; background: var(--surface-2); color: var(--text-2); border: 1px solid var(--border); }

	@media (max-width: 760px) {
		.top { grid-template-columns: minmax(0, 1fr); }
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
	.mpct { font-size: 2.2rem; font-weight: 700; line-height: 1; letter-spacing: -0.02em; }
	.mdelta { font-size: 0.82rem; font-weight: 700; color: var(--bad); }
	.mdelta.up { color: var(--good); }
	.mhypo { padding: 10px 14px; border-style: dashed; display: flex; flex-direction: column; gap: 8px; }
	.mhyporow { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
	.mgroup { display: flex; flex-direction: column; gap: 6px; }
	.mgrouphead { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
	.mitems { display: flex; flex-direction: column; gap: 6px; }
	.mitem { display: flex; align-items: center; gap: 10px; padding: 10px 12px; }
	.mitemname { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
	.mitemname > span:first-child { font-size: 0.9rem; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.mitem { transition: border-color 0.2s ease; }
	.mitem:not(.pulsing):hover { border-color: var(--text-3); }
	.mitem.hyp:not(.pulsing):hover { border-style: dashed; }
	.xb.mx { flex: none; width: 32px; height: 32px; opacity: 1; pointer-events: auto; }
	.mitemstatic { font-size: 0.95rem; font-weight: 700; flex: none; }
	.mitem.deleted { opacity: 0.45; text-decoration: line-through; }
	.mitem.pulsing { animation: highlight-card 0.8s ease-in-out 0.55s; }
	@keyframes highlight-card {
		20%, 70% { background: color-mix(in srgb, var(--accent) 22%, transparent); border-color: var(--accent); }
	}
	.msummary h2 { margin: 0 0 8px; }
	.msumrow { display: flex; align-items: center; gap: 10px; padding: 9px 0; border-top: 1px solid var(--border); }
	.msumrow:first-child { border-top: 0; }
	.mname { flex: 1 1 auto; min-width: 0; font-size: 0.9rem; }
	.msumrow.total .mname { font-weight: 700; }
	.mgrade { width: 52px; text-align: right; font-weight: 700; }
	.mcounts { width: 40px; text-align: right; }

	@media (max-width: 760px) {
		/* zero height so it takes no room, the gradient hangs below it over the scrolling content */
		.tfade { display: block; position: sticky; top: 0; z-index: 3; height: 0; pointer-events: none; }
		.tfade::after { content: ''; position: absolute; left: -16px; right: -16px; top: -4px; height: 32px; background: linear-gradient(to bottom, var(--surface), color-mix(in srgb, var(--surface) 0%, transparent)); opacity: 0; transition: opacity 0.2s ease; }
		.tfade.on::after { opacity: 1; }
		:global(:root[data-motion='reduce']) .tfade::after { transition: none; }
		.desktop-only { display: none; }
		.mobile-only { display: flex; }
	}
</style>
