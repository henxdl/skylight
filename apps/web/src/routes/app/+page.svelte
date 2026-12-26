<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script module lang="ts">
	// a swipe peek rolls its own greeting, the live page starts from it so the swap animates
	let carried = '';
</script>

<script lang="ts">
	import {
		briefEvent,
		computeGpaReport,
		currentGpaCourses,
		isTardy,
		MAX_ADDED,
		priorGpaCourses,
		schoolYearOf,
		type Brief,
		type ChangeSet,
		type SnapshotCourse
	} from '@skylight/core';
	import { tick, untrack } from 'svelte';
	import { backOut, cubicOut } from 'svelte/easing';
	import type { TransitionConfig } from 'svelte/transition';
	import { aimAttendance } from '$lib/attendanceTarget';
	import { gotoApp } from '$lib/navigate';
	import AiOverview from '$lib/components/AiOverview.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import { openCourseSheet } from '$lib/components/ClassDetailSheet.svelte';
	import CountUp from '$lib/components/CountUp.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import OverallChart from '$lib/components/OverallChart.svelte';
	import Progress from '$lib/components/Progress.svelte';
	import { bellNow, passingNow, shortLeft } from '$lib/bell';
	import { gradeColor, letter } from '$lib/color';
	import { decoyPct, fmtDecoy } from '$lib/decoy';
	import { decoyActivity } from '$lib/decoyRow';
	import { dcGrade, isDc, setDcGrade, type DcPeriod } from '$lib/dualCredit';
	import { greeting } from '$lib/greetings';
	import { BURST_MS, isBurst, recentOpens, rotateStatus } from '$lib/messages';
	import { ms } from '$lib/motion';
	import { isPeek } from '$lib/peek';
	import { markReturning } from '$lib/returning';
	import { app } from '$lib/state.svelte';
	import { showToast } from '$lib/toast.svelte';
	import { takeArrival } from '$lib/arrival';
	import {
		SEMESTER_COLUMNS,
		addedGpaCourses,
		buildDigest,
		courseGrade,
		coursePeriod,
		currentSemester,
		daysBetween,
		fmtPct,
		isoToday,
		latestPeriod,
		periodLabel,
		periodView,
		prettyCourse,
		readGrade,
		skywardCourses,
		timeAgo,
		untilLabel,
		visibleCourses,
		type Semester
	} from '$lib/derive';

	const snap = $derived(app.snapshot!);
	// which gpa rules apply depends on the graduating class
	const CFG = $derived(app.gpaCfg);
	const peek = isPeek();
	if (!peek) markReturning(location.host);
	// the class timer wants 15s, per second near the end; the app clock also wakes it on resume
	let ticked = $state(Date.now());
	$effect(() => {
		if (peek) return;
		const t = setInterval(() => (ticked = Date.now()), closing ? 1000 : 15_000);
		return () => clearInterval(t);
	});
	const clock = $derived(Math.max(ticked, app.clock));
	const today = $derived.by(() => {
		void clock;
		return isoToday();
	});
	const profile = $derived(snap.profile ?? null);
	const fname = $derived(profile ? `${profile.firstName} ${profile.lastName}`.trim() : '');

	const sem = $derived<Semester>(currentSemester(snap));
	const cols = $derived(SEMESTER_COLUMNS[sem]);

	const mPeriod = $derived(cols.nw.findLast((p) => snap.courses.some((c) => c.periods[p])) ?? cols.nw[0]!);
	const mKey = $derived(app.phoneGrade === 'nineweeks' ? mPeriod : app.phoneGrade === 'year' ? 'FIN' : sem);
	const YEAR_NW = [...SEMESTER_COLUMNS.S1.nw, ...SEMESTER_COLUMNS.S2.nw];
	const semLab = $derived(cols.label.replace('Semester', 'Sem'));
	const semHead = $derived(cols.label.replace(/Sem(?:ester)? (\d)/, (_, n: string) => `${n === '1' ? '1st' : n === '2' ? '2nd' : n} Semester`));
	const mHead = $derived(app.phoneGrade === 'nineweeks' ? periodLabel(mPeriod) : app.phoneGrade === 'year' ? 'Year' : semLab);

	// skyward's final when it has one, else the mean of the graded semesters
	function yearGrade(c: SnapshotCourse): number | null {
		const fin = c.grid.FIN?.percent;
		if (fin != null) return fin;
		const s = (['S1', 'S2'] as const).map((p) => courseGrade(c, p, app.whatIf[c.id])).filter((g): g is number => g != null);
		return s.length ? s.reduce((a, g) => a + g, 0) / s.length : null;
	}

	function dcRow(c: SnapshotCourse) {
		const g = dcGrade(c, sem, app.added);
		const both = (['S1', 'S2'] as const).map((p) => dcGrade(c, p, app.added)).filter((v): v is number => v != null);
		const year = c.grid.FIN?.percent ?? (both.length ? both.reduce((a, v) => a + v, 0) / both.length : null);
		const nw = cols.nw.map((p) => dcGrade(c, p as DcPeriod, app.added));
		return { c, dc: true, period: coursePeriod(snap, c), nw, exam: c.grid[cols.exam]?.percent ?? null, sem: g, cur: dcGrade(c, mPeriod as DcPeriod, app.added), year };
	}

	const rows = $derived(
		visibleCourses(snap)
			.map((c) =>
				isDc(c)
					? dcRow(c)
					: {
							c,
							dc: false,
							period: coursePeriod(snap, c),
							nw: cols.nw.map((p) => courseGrade(c, p, app.whatIf[c.id])),
							exam: c.grid[cols.exam]?.percent ?? null,
							sem: courseGrade(c, sem, app.whatIf[c.id]),
							cur: courseGrade(c, mPeriod, app.whatIf[c.id]),
							year: yearGrade(c)
						}
			)
			.sort((a, b) => (a.period ? Number(a.period.split('/')[0]) : 99) - (b.period ? Number(b.period.split('/')[0]) : 99))
	);

	// key is view:courseId, the desktop table and the phone list both render the row
	let editing = $state('');
	let draft = $state('');
	let orig = '';
	let bad = $state(false);
	const draftOf = (v: number | null): string => (v == null ? '' : String(Math.round(v * 10) / 10));
	function startDc(key: string, v: number | null) {
		orig = draft = draftOf(v);
		bad = false;
		editing = key;
	}
	function grab(node: HTMLInputElement) {
		node.focus();
		node.select();
	}
	function refocus(key: string) {
		void tick().then(() => document.querySelector<HTMLElement>(`[data-dcedit="${key}"]`)?.focus());
	}
	function saveDc(c: SnapshotCourse, key: string, p: DcPeriod, enter: boolean) {
		if (editing !== key) return;
		const v = readGrade(draft);
		if (v === undefined && enter) {
			bad = true;
			return;
		}
		editing = '';
		if (enter) refocus(key);
		if (v === undefined || draft.trim() === orig) return;
		if (!setDcGrade(c, p, v)) showToast(`You can add up to ${MAX_ADDED} classes.`, 'error');
	}
	function onDcKey(e: KeyboardEvent, c: SnapshotCourse, key: string, p: DcPeriod) {
		if (e.key === 'Enter') {
			e.preventDefault();
			saveDc(c, key, p, true);
		} else if (e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			editing = '';
			refocus(key);
		}
	}

	// sheet over home, so back closes it and lands here instead of on grades
	function openSheet(e: MouseEvent, id: string) {
		if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
		e.preventDefault();
		openCourseSheet(id);
	}
	type HomeRow = (typeof rows)[number];
	const rowLabel = (r: HomeRow): string => {
		const g = (lab: string, v: number | null) => `${lab} ${v == null ? 'no grade' : fmtPct(v)}`;
		const nws = cols.nw.map((p, i) => g(p, r.nw[i] ?? null));
		const parts = [prettyCourse(r.c.name), ...nws, ...(hasExam ? [g('Exam', r.exam)] : []), g(semLab, r.sem)];
		if (r.period) parts.unshift(`Period ${r.period}`);
		return parts.join(', ');
	};

	// right after a rollover the classes are listed but nothing in the new semester is graded yet
	const awaiting = $derived(rows.length > 0 && rows.every((r) => r.sem == null && r.exam == null));
	// exam column is a dash until skyward posts a grade, not worth the space before that
	const hasExam = $derived(rows.some((r) => r.exam != null));

	const graded = $derived(rows.filter((r) => r.sem != null && !CFG.excludedFromGpa(r.c.name)));

	// ranked classes match GPA's rules, so this headline stays consistent with the GPA page
	const mean = (xs: number[]) => (xs.length ? xs.reduce((s, n) => s + n, 0) / xs.length : null);
	const rankedRows = $derived(graded.filter((r) => CFG.countsForRank(r.c.name)));
	const ranked = $derived(mean(rankedRows.map((r) => r.sem!)));
	const cumulative = $derived(mean(graded.map((r) => r.sem!)));
	const headline = $derived(ranked ?? cumulative);
	const headlineLabel = $derived(ranked == null ? 'Cumulative average' : `Ranked classes · ${semLab}`);

	// same blend as the semester headline, for the latest nine-weeks column (mobile hero)
	const nwLatest = (r: (typeof rows)[number]) => r.nw.at(-1) ?? null;
	const nwGraded = $derived(rows.filter((r) => nwLatest(r) != null && !CFG.excludedFromGpa(r.c.name)));
	const nwRanked = $derived(mean(nwGraded.filter((r) => CFG.countsForRank(r.c.name)).map((r) => nwLatest(r)!)));
	const nwCumulative = $derived(mean(nwGraded.map((r) => nwLatest(r)!)));
	const nwHeadline = $derived(nwRanked ?? nwCumulative);
	const nwLabel = $derived(cols.nw.at(-1) ?? 'NW');

	const weekAgo = $derived(new Date(Date.parse(today) - 7 * 86_400_000).toISOString().slice(0, 10));
	const week = $derived(
		snap.courses
			.flatMap((c) => Object.values(c.periods).flatMap((p) => p.assignments))
			.filter((a) => a.earned != null && a.possible != null && a.dueDate && a.dueDate >= weekAgo && !a.noCount)
	);
	const weekAvg = $derived(
		week.length ? (week.reduce((s, a) => s + a.earned!, 0) / week.reduce((s, a) => s + a.possible!, 0)) * 100 : null
	);
	const current = $derived(latestPeriod(snap));
	const termEnd = $derived(
		snap.courses.map((c) => c.periods[current]?.termEnd).filter((d): d is string => !!d).sort().at(-1) ?? null
	);
	const daysLeft = $derived(termEnd ? Math.max(0, daysBetween(today, termEnd)) : null);

	type Row = Brief & { key: string; at: string; courseId: string | null; period: string | null; assignmentIds: string[]; dayIds?: string[]; inbox?: boolean };
	const opensPage = (r: Row): boolean => !!r.courseId || !!r.dayIds || !!r.inbox;

	const rowsOf = (set: ChangeSet): Row[] =>
		set.events.map((e) => {
			const b = briefEvent(e);
			return {
				key: `${set.at}:${b.title}:${b.line}`,
				at: set.at,
				...b,
				courseId: e.type === 'grade' || e.type === 'missing' || e.type === 'exam' ? e.courseId : null,
				...(e.type === 'attendance' ? { dayIds: e.days.map((d) => d.id) } : {}),
				...(e.type === 'message' ? { inbox: true } : {}),
				period: e.type === 'grade' ? e.period : null,
				assignmentIds: e.type === 'grade' ? e.items.map((it) => it.id) : []
			};
		});

	const signed = (d: number | null) => (d == null ? '' : `${d > 0.004 ? '+' : d < -0.004 ? '−' : '±'}${Math.abs(d).toFixed(1)}`);
	const moved = (r: Row) => r.before != null && r.after != null;
	const decoyOf = (r: Row) => decoyActivity(r, r.courseId ? decoyPct(`${r.courseId}:${sem}`) : null);

	// row that points at a real course: open grades on the period it happened in, highlight the changed items
	async function goToCourse(row: Row) {
		if (row.inbox) {
			await gotoApp(location.hostname, '/app/inbox');
			return;
		}
		if (row.dayIds) {
			aimAttendance(row.dayIds);
			await gotoApp(location.hostname, '/app/attendance');
			return;
		}
		if (!row.courseId) return;
		openCourseSheet(row.courseId, row.period ? { period: row.period, assignmentIds: row.assignmentIds } : undefined);
	}
	function onRowClick(ev: MouseEvent, row: Row) {
		if (!opensPage(row) || ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
		ev.preventDefault();
		void goToCourse(row);
	}
	function onRowKeydown(ev: KeyboardEvent, row: Row) {
		if (!opensPage(row) || (ev.key !== 'Enter' && ev.key !== ' ')) return;
		ev.preventDefault();
		void goToCourse(row);
	}

	const MAX_NEWS = 60;
	const news = $derived(app.activity.flatMap(rowsOf).slice(0, MAX_NEWS));

	const recent = $derived.by(() => {
		const items: Row[] = [];
		for (const c of snap.courses) {
			for (const p of Object.values(c.periods)) {
				for (const a of p.assignments) {
					if (!a.dueDate || a.earned == null || a.possible == null || a.possible <= 0 || a.noCount) continue;
					items.push({
						key: `${c.id}:${a.id}`,
						at: a.dueDate,
						kind: 'grade',
						title: prettyCourse(c.name),
						line: `${a.name} · ${fmtPct((a.earned / a.possible) * 100)} (${a.earned}/${a.possible})`,
						before: null,
						after: null,
						delta: null,
						courseId: c.id,
						period: p.period,
						assignmentIds: [a.id]
					});
				}
			}
		}
		items.push(...news);
		return items.sort((x, y) => Date.parse(y.at) - Date.parse(x.at));
	});
	// once the page scrolls the card has no fixed height to fill, so it's a flat few with "all activity" for the rest
	const SCROLL_NEWS = 5;
	// same conditions as the two media queries below that switch .home to height: auto
	const SCROLL_MQ = '(max-width: 1100px), (max-height: 760px)';
	let scrolls = $state(false);
	$effect(() => {
		const mq = matchMedia(SCROLL_MQ);
		scrolls = mq.matches;
		const on = () => (scrolls = mq.matches);
		mq.addEventListener('change', on);
		return () => mq.removeEventListener('change', on);
	});
	const recentPreview = $derived(recent.slice(0, scrolls ? SCROLL_NEWS : MAX_NEWS));
	// height of the mask's fade on .preview
	const PREVIEW_FADE = 36;
	let previewEl = $state<HTMLUListElement | null>(null);
	let tabbable = $state(Infinity);
	// the list can't scroll, so a row under the fade could take focus out of sight
	$effect(() => {
		const el = previewEl;
		void recentPreview;
		if (!el || scrolls || peek) {
			tabbable = Infinity;
			return;
		}
		const items = [...el.children] as HTMLElement[];
		const top = items[0]?.offsetTop ?? 0;
		const ro = new ResizeObserver(() => {
			const end = el.clientHeight - PREVIEW_FADE;
			const i = items.findIndex((it) => it.offsetTop - top + it.offsetHeight > end);
			tabbable = i < 0 ? items.length : i;
		});
		ro.observe(el);
		if (items[0]) ro.observe(items[0]);
		return () => ro.disconnect();
	});

	const att = $derived(snap.attendance);
	const lastAbsence = $derived(att?.days[0] ?? null);
	const hasTotals = $derived(!!att && Object.values(att.totals).some((v) => v != null));
	// skyward sometimes leaves out the totals strip, the day list still has the marks
	const fromDays = $derived.by(() => {
		const legend = att?.legend ?? null;
		const year = schoolYearOf(today);
		const days = (att?.days ?? []).filter((d) => schoolYearOf(d.date) === year);
		return {
			listed: days.length,
			absent: days.filter((d) => d.marks.some((m) => !isTardy(m, legend))).length,
			tardies: days.reduce((n, d) => n + d.marks.filter((m) => isTardy(m, legend)).length, 0)
		};
	});

	const gpa = $derived(
		computeGpaReport(
			[...currentGpaCourses({ ...snap, courses: skywardCourses(snap.courses, app.added) }, today), ...addedGpaCourses(app.added, currentSemester(snap))],
			snap.academicHistory ? priorGpaCourses(snap.academicHistory, schoolYearOf(today)) : [],
			CFG
		)
	);
	// ranked falls back to cumulative like the gpa page, not every student has ranked classes
	const glanceGpa = $derived(
		app.defaultGpa === 'ranked'
			? gpa.ranked.withCurrent ?? gpa.cumulative.withCurrent
			: app.defaultGpa === 'unweighted'
				? gpa.unweighted.withCurrent
				: gpa.cumulative.withCurrent
	);

	const fmtShortDate = (iso: string) => {
		const [, m, d] = iso.split('-');
		return `${Number(m)}/${Number(d)}`;
	};

	// one point per graded assignment, replays every class's history and resamples the average at each change date so the line has a shape
	const trend = $derived.by(() => {
		const timelines = snap.courses
			.filter((c) => !CFG.excludedFromGpa(c.name))
			.map((c) => cols.nw.flatMap((p) => periodView(c, p, app.whatIf[c.id]).history).sort((a, b) => (a.date < b.date ? -1 : 1)));
		const dates = [...new Set(timelines.flatMap((h) => h.map((pt) => pt.date)))].sort();
		const points: { label: string; percent: number }[] = [];
		for (const date of dates) {
			const vals = timelines
				.map((h) => h.filter((pt) => pt.date <= date).at(-1)?.percent)
				.filter((v): v is number => v != null);
			if (vals.length) points.push({ label: fmtShortDate(date), percent: mean(vals)! });
		}
		return points;
	});

	// phone-only compact delta+sparkline, the full trend chart has no room there
	function heroSparkPoints(pts: readonly { percent: number }[]): string {
		if (pts.length < 2) return '';
		const vals = pts.map((p) => p.percent);
		const min = Math.min(...vals);
		const span = Math.max(...vals) - min || 1;
		const w = 64, h = 22, pad = 2;
		return vals
			.map((v, i) => {
				const x = (i / (vals.length - 1)) * w;
				const y = h - pad - ((v - min) / span) * (h - pad * 2);
				return `${x.toFixed(1)},${y.toFixed(1)}`;
			})
			.join(' ');
	}
	const heroDelta = $derived(trend.length >= 2 ? trend.at(-1)!.percent - trend[0]!.percent : null);
	const heroDeltaColor = $derived(heroDelta == null ? 'var(--text-3)' : heroDelta > 0.004 ? 'var(--good)' : heroDelta < -0.004 ? 'var(--bad)' : 'var(--text-3)');
	const heroSpark = $derived(heroSparkPoints(trend));

	// incognito decoys: made-up figures (lib/decoy.ts) drawn over the blurred real ones, off when the setting says plain blur only
	const decoyOn = $derived(app.decoys !== false);
	const dt = (seed: string): string | undefined => (decoyOn ? `${fmtDecoy(seed)}%` : undefined);
	const dcol = (seed: string): string => gradeColor(decoyPct(seed));
	const dnudge = (seed: string): number => 0.1 + (decoyPct(seed) - 99) / 0.95;
	// one headline everywhere it shows (hero, trend figure, chart end), cumulative a bit under it like the real one
	const headDecoy = decoyPct('headline');
	const cumDecoy = Math.max(99, Math.min(decoyPct('cumulative'), headDecoy - 0.3));
	const TREND_RISE = 1.4;
	// same point count and labels as the real trend so the fake chart has the same axis and marker density
	const decoyTrend = $derived.by(() => {
		const n = trend.length >= 8 ? Math.min(40, trend.length) : 8;
		const steps = Array.from({ length: n - 1 }, (_, i) => decoyPct(`trend:${i}`) - 98.9);
		const tot = steps.reduce((s, x) => s + x, 0);
		let v = headDecoy - TREND_RISE;
		return Array.from({ length: n }, (_, i) => {
			const label =
				trend.length >= 8
					? trend[Math.round((i / (n - 1)) * (trend.length - 1))]!.label
					: fmtShortDate(new Date(Date.parse(today) - (n - 1 - i) * 86_400_000).toISOString().slice(0, 10));
			if (i) v += (steps[i - 1]! / tot) * TREND_RISE;
			return { label, percent: i === n - 1 ? headDecoy : v };
		});
	});
	const decoySpark = $derived(heroSparkPoints(decoyTrend));

	// flips on for a moment after incognito changes, the css staggers the fade down the rows while it's set
	let tog = $state(false);
	let wasIncog = app.incognito;
	$effect(() => {
		const on = app.incognito;
		if (on === wasIncog) return;
		wasIncog = on;
		if (!ms(1)) return;
		tog = true;
		const t = setTimeout(() => (tog = false), ms(1200));
		return () => clearTimeout(t);
	});

	const digest = $derived(
		buildDigest(cols.label, rows.map((r) => ({ name: r.c.name, sem: r.sem })), news.slice(0, 5).map((n) => `${n.title}: ${n.line}`), cumulative)
	);

	const filling = $derived(app.syncing && !!snap.incomplete);

	let status = $state('');
	$effect(() => {
		if (!app.syncing || peek) {
			status = '';
			return;
		}
		return rotateStatus((line) => (status = line));
	});

	const nextSync = $derived(app.autoCheck && app.nextCheckAt ? untilLabel(app.nextCheckAt, clock) : '');
	// null outside class time, which also turns the class greeting off
	const bell = $derived(bellNow(snap, new Date(clock)));
	const pass = $derived(passingNow(snap, new Date(clock)));
	// moves only when the hour or class changes, so the greeting holds still while you look at it
	const era = $derived(`${new Date(clock).getHours()}:${bell?.period ?? ''}:${pass?.period ?? ''}`);
	const now = $derived.by(() => {
		void era;
		return untrack(() => new Date(clock));
	});
	const inClass = $derived(bellNow(snap, now));
	const walking = $derived(passingNow(snap, now));
	const opens = isBurst() ? recentOpens(BURST_MS) : null;
	const roll = Math.random();
	const hello = $derived(
		greeting(
			profile?.firstName ?? '',
			now,
			() => roll,
			inClass ? { course: prettyCourse(inClass.course), first: inClass.first, last: inClass.last, frac: inClass.frac, left: inClass.left, gone: inClass.gone } : null,
			snap.courses.map((c) => prettyCourse(c.name)),
			{ passing: walking ? prettyCourse(walking.next) : null, opens, still: false, left: bell && bell.period === inClass?.period ? bell.left : null }
		)
	);

	let said = $state(untrack(() => (peek ? hello : carried || hello)));
	$effect(() => {
		said = hello;
	});
	$effect(() => {
		if (!peek) return;
		carried = untrack(() => hello);
		// deferred, the live page mounts in the same flush that removes the peek
		return () => void setTimeout(() => (carried = ''));
	});
	const phone = (): boolean => matchMedia('(max-width: 760px)').matches;
	function sayIn(node: Element): TransitionConfig {
		const el = node as HTMLElement;
		const to = el.offsetHeight;
		const old = [...el.parentElement!.children].find((n) => n !== el) as HTMLElement | undefined;
		const from = old?.offsetHeight ?? to;
		return {
			duration: phone() ? ms(340) : 0,
			easing: cubicOut,
			css: (t) => {
				const k = Math.max(0, (t - 0.3) / 0.7);
				return `height: ${(from + (to - from) * t).toFixed(1)}px; opacity: ${k.toFixed(3)}; transform: translateY(${((1 - k) * 8).toFixed(1)}px)`;
			}
		};
	}
	function sayOut(node: Element): TransitionConfig {
		// keyframes can't animate position, out of flow so only the incoming line sets the height
		if (phone()) (node as HTMLElement).style.cssText = 'position: absolute; top: 0; left: 0; right: 0';
		return { duration: phone() ? ms(160) : 0, easing: cubicOut, css: (t, u) => `opacity: ${t}; transform: translateY(${(u * -6).toFixed(1)}px)` };
	}
	function barIn(_n: Element): TransitionConfig {
		if (!phone()) return { delay: tmr ? ms(140) : 0, duration: ms(260), easing: cubicOut, css: (t, u) => `opacity: ${t}; translate: 0 ${(u * 8).toFixed(1)}px` };
		return { duration: ms(420), easing: backOut, css: (t) => `opacity: ${Math.min(1, t)}; scale: ${t.toFixed(3)} 1` };
	}
	function barOut(_n: Element): TransitionConfig {
		if (!phone()) return { duration: ms(180), easing: cubicOut, css: (t, u) => `opacity: ${t}; translate: 0 ${(u * 8).toFixed(1)}px` };
		return { duration: ms(260), easing: cubicOut, css: (t) => `opacity: ${t}; scale: 1 ${t.toFixed(3)}` };
	}

	const closing = $derived((bell?.secs ?? pass?.secs ?? Infinity) <= 75);
	const tmr = $derived.by(() => {
		if (bell) {
			const name = prettyCourse(bell.course);
			const span = shortLeft(bell.secs);
			return {
				id: `class:${bell.period}`,
				cap: `Period ${bell.period} · ${name}`,
				left: span.n,
				unit: `${span.unit} left`,
				foot: `Ends at ${bell.ends}`,
				frac: bell.frac,
				aria: `${bell.left} ${bell.left === 1 ? 'minute' : 'minutes'} left in ${name}`
			};
		}
		if (!pass) return null;
		const name = prettyCourse(pass.next);
		const span = shortLeft(pass.secs);
		return {
			id: `pass:${pass.period}`,
			cap: `Next: Period ${pass.period} · ${name}`,
			left: span.n,
			unit: `${span.unit} to get there`,
			foot: `Starts at ${pass.starts}`,
			frac: pass.frac,
			aria: `${pass.left} ${pass.left === 1 ? 'minute' : 'minutes'} until ${name}`
		};
	});

	let tmrId = '';
	let ticking = false;
	$effect.pre(() => {
		const id = tmr && !app.syncing ? tmr.id : '';
		ticking = id === tmrId;
		tmrId = id;
	});
	function rollMin(_n: Element, { dir }: { dir: number }): TransitionConfig {
		return { duration: ticking ? ms(280) : 0, easing: cubicOut, css: (t, u) => `opacity: ${t}; transform: translateY(${(dir * u * 70).toFixed(1)}%)` };
	}

	const refresh = () => app.retrySync();

	// cursor spotlight for home's cards, read by the .card rules below
	// every card within SPOT_REACH glows so it spills into neighbours, listener is on document to follow the pointer in the margins
	const SPOT_REACH = 260;
	let homeEl = $state<HTMLDivElement | null>(null);
	const arrive = takeArrival();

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
		const sc = el;
		if (!el || !sc || peek) return;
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
	$effect(() => {
		const root = homeEl;
		if (!root || peek || (typeof matchMedia !== 'undefined' && !matchMedia('(hover: hover)').matches)) return;
		let raf = 0;
		let px = 0;
		let py = 0;
		let lit = new Set<HTMLElement>();
		// cards fading out keep their last position until the fade ends, so the glow shrinks in place
		const fading = new Map<HTMLElement, ReturnType<typeof setTimeout>>();
		const clear = (el: HTMLElement) => {
			clearTimeout(fading.get(el));
			fading.delete(el);
			el.classList.remove('spotlit', 'spot-on');
			el.style.removeProperty('--spot-x');
			el.style.removeProperty('--spot-y');
		};
		function fade(el: HTMLElement) {
			el.classList.remove('spot-on');
			clearTimeout(fading.get(el));
			fading.set(el, setTimeout(() => clear(el), ms(300)));
		}
		function paint() {
			raf = 0;
			const next = new Set<HTMLElement>();
			// every rect read before any write, so a frame costs one layout instead of one per card
			const near = [...root!.querySelectorAll<HTMLElement>('.card')].flatMap((card) => {
				const r = card.getBoundingClientRect();
				// distance from the pointer to the card's box, 0 when inside it
				const dx = Math.max(r.left - px, 0, px - r.right);
				const dy = Math.max(r.top - py, 0, py - r.bottom);
				return Math.hypot(dx, dy) > SPOT_REACH ? [] : [{ card, r }];
			});
			let fresh = false;
			for (const { card } of near) {
				if (fading.has(card)) {
					clearTimeout(fading.get(card));
					fading.delete(card);
				} else if (!card.classList.contains('spotlit')) {
					card.classList.add('spotlit');
					fresh = true;
				}
			}
			// commit the faded-out state first so the fade in actually transitions
			if (fresh) void root!.offsetWidth;
			for (const { card, r } of near) {
				next.add(card);
				card.classList.add('spot-on');
				const x = ((px - r.left) / r.width) * 100;
				const y = ((py - r.top) / r.height) * 100;
				card.style.setProperty('--spot-x', `${x.toFixed(1)}%`);
				card.style.setProperty('--spot-y', `${y.toFixed(1)}%`);
			}
			for (const el of lit) if (!next.has(el)) fade(el);
			lit = next;
		}
		function onMove(e: PointerEvent) {
			px = e.clientX;
			py = e.clientY;
			if (!raf) raf = requestAnimationFrame(paint);
		}
		function onLeave() {
			if (raf) cancelAnimationFrame(raf);
			raf = 0;
			for (const el of lit) fade(el);
			lit = new Set();
		}
		const onOut = (e: PointerEvent) => {
			if (!e.relatedTarget) onLeave();
		};
		document.addEventListener('pointermove', onMove, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		document.addEventListener('pointerout', onOut);
		window.addEventListener('blur', onLeave);
		return () => {
			document.removeEventListener('pointermove', onMove);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			document.removeEventListener('pointerout', onOut);
			window.removeEventListener('blur', onLeave);
			if (raf) cancelAnimationFrame(raf);
			for (const el of new Set([...lit, ...fading.keys()])) clear(el);
		};
	});
</script>

<svelte:head><title>Dashboard · Skylight</title></svelte:head>

{#snippet trow(r: HomeRow, ri: number)}
	<a class="trow" class:no-exam={!hasExam} class:incog={app.incognito} style:--i={ri} href="/app/courses/{r.c.id}" aria-label={rowLabel(r)} data-sheet-link onclick={(e) => openSheet(e, r.c.id)}>
		<span class="per" title="Class period">{r.period ?? '–'}</span>
		<span class="name">
			{prettyCourse(r.c.name)}
			{#if app.hasWhatIf(r.c.id)}<em class="tag">what-if</em>{/if}
			{#if r.c.missingAssignments}<em class="tag miss">{r.c.missingAssignments} missing</em>{/if}
		</span>
		{#if r.dc}{#each cols.nw as p, i (p)}<span class="nwcell" style:grid-column={3 + i} aria-hidden="true"></span>{/each}{:else}{#each r.nw as g, i (i)}<span class="r num sm nwcell" class:dc={g != null} data-label={cols.nw[i]} data-decoy={dt(`${r.c.id}:${cols.nw[i]}`)} style:--dc={dcol(`${r.c.id}:${cols.nw[i]}`)} style:grid-column={3 + i} style:color={gradeColor(g)}>{#if g == null && filling && r.c.grid[cols.nw[i]!]}<i class="skeleton cell"></i>{:else}{fmtPct(g)}{/if}</span>{/each}{/if}
		{#if hasExam}<span class="r num sm examcell" class:dc={r.exam != null} data-label="Exam" data-decoy={dt(`${r.c.id}:exam`)} style:--dc={dcol(`${r.c.id}:exam`)} style:color={gradeColor(r.exam)}>{fmtPct(r.exam)}</span>{/if}
		{#if r.dc}<span class="semcell" aria-hidden="true"></span>{:else}<span class="r semcell num" class:dc={r.sem != null} data-label="Sem" style:--dc={dcol(`${r.c.id}:${sem}`)} style:color={gradeColor(r.sem)}>
			{#if r.sem == null && filling && cols.nw.some((p) => r.c.grid[p])}<i class="skeleton cell wide"></i>{:else}<b>{fmtPct(r.sem)}</b><i>{letter(r.sem)}</i>{/if}
			{#if decoyOn && r.sem != null}<small class="alt" aria-hidden="true"><b>{fmtDecoy(`${r.c.id}:${sem}`)}%</b><i>{letter(decoyPct(`${r.c.id}:${sem}`))}</i></small>{/if}
		</span>{/if}
		<span class="go" aria-hidden="true"><Icon name="arrow" size={15} /></span>
	</a>
{/snippet}

{#snippet mrow(r: HomeRow, ri: number)}
	{@const first = r.nw.find((g) => g != null) ?? null}
	{@const last = r.nw.at(-1) ?? null}
	{@const trend = last != null && first != null && last !== first ? Math.round(last - first) : null}
	{@const shown = r.dc ? (app.phoneGrade === 'nineweeks' ? r.cur : r.sem) : app.phoneGrade === 'nineweeks' ? r.cur : app.phoneGrade === 'year' ? r.year : r.sem}
	{@const pending = shown == null && filling && (app.phoneGrade === 'nineweeks' ? !!r.c.grid[mPeriod] : (app.phoneGrade === 'year' ? YEAR_NW : cols.nw).some((p) => r.c.grid[p]))}
	<a class="mrow" class:incog={app.incognito} style:--i={ri} href="/app/courses/{r.c.id}" aria-label="{r.period ? `Period ${r.period}, ` : ''}{prettyCourse(r.c.name)}, {r.dc && app.phoneGrade !== 'nineweeks' ? semLab : mHead} {shown == null ? 'no grade' : fmtPct(shown)}" data-sheet-link onclick={(e) => openSheet(e, r.c.id)}>
		<span class="per" title="Class period">{r.period ?? '–'}</span>
		<span class="mname">
			<span class="mtitle">{prettyCourse(r.c.name)}</span>
		</span>
		{#if r.dc}<span class="mgrade dcgap" aria-hidden="true"></span>{:else}<span class="mgrade" class:dc={shown != null} style:--dc={dcol(`${r.c.id}:${mKey}`)}>
			{#if pending}<i class="skeleton cell"></i>{:else}<span class="num" style:color={gradeColor(shown)}>{fmtPct(shown)}</span>{/if}
			{#if decoyOn && shown != null}<small class="alt" aria-hidden="true"><span class="num">{fmtDecoy(`${r.c.id}:${mKey}`)}%</span></small>{/if}
		</span>{/if}
		<span class="mtrend num" class:dc={trend != null} data-decoy={decoyOn ? `+${Math.max(1, Math.round(dnudge(`${r.c.id}:trend`)))}` : undefined} style:--dc="var(--text-3)" style:color={trend == null ? 'var(--text-3)' : trend > 0 ? 'var(--good)' : trend < 0 ? 'var(--bad)' : 'var(--text-3)'}>
			{trend == null ? '' : trend > 0 ? `+${trend}` : trend < 0 ? `−${-trend}` : '±0'}
		</span>
	</a>
{/snippet}

{#snippet dcEdit(r: HomeRow, v: 'd' | 'm')}
	{#if v === 'd'}
		<div class="dcgrid" class:no-exam={!hasExam}>
			{#each cols.nw as p, i (p)}{@render dcCell(r, v, p as DcPeriod, r.nw[i] ?? null, 3 + i)}{/each}
			{@render dcCell(r, v, sem, r.sem, hasExam ? 6 : 5)}
		</div>
	{:else if app.phoneGrade === 'nineweeks'}
		{@render dcCell(r, v, mPeriod as DcPeriod, r.cur, 0)}
	{:else}
		{@render dcCell(r, v, sem, r.sem, 0)}
	{/if}
{/snippet}

{#snippet dcCell(r: HomeRow, v: 'd' | 'm', p: DcPeriod, g: number | null, col: number)}
	{@const key = `${v}:${r.c.id}:${p}`}
	{@const name = prettyCourse(r.c.name)}
	{@const isSem = p === 'S1' || p === 'S2'}
	{@const lab = isSem ? semLab : periodLabel(p)}
	<span class="dcslot {v}" class:nw={!isSem} style:grid-column={col || undefined}>
		{#if editing === key}
			<input class="dcin num" class:bad use:grab bind:value={draft} aria-label="{name} {lab} grade, a percent or a letter" aria-invalid={bad} autocomplete="off" enterkeyhint="done" spellcheck="false" maxlength="6" oninput={() => (bad = false)} onkeydown={(e) => onDcKey(e, r.c, key, p)} onblur={() => saveDc(r.c, key, p, false)} />
		{:else}
			<button class="dcedit" class:dc={g != null} type="button" data-dcedit={key} title={isSem ? `Set your ${lab} grade, or enter both nine weeks and it's their average` : `Set your ${lab} grade`} aria-label="Edit {name} {lab} grade, {g == null ? 'not set' : fmtPct(g)}" data-decoy={g != null ? dt(`${r.c.id}:${p}`) : undefined} style:--dc={dcol(`${r.c.id}:${p}`)} onclick={() => startDc(key, g)}>
				{#if g == null}<span class="dcadd">{v === 'd' && !isSem ? 'Add' : 'Add grade'}</span>{:else}<b class="num" style:color={gradeColor(g)}>{fmtPct(g)}</b>{#if v === 'd' && isSem}<i style:color={gradeColor(g)}>{letter(g)}</i>{/if}{/if}
				{#if v === 'm'}<small class="faint">{lab}</small>{/if}
			</button>
		{/if}
	</span>
{/snippet}

<div class="home" class:arrive class:dcon={decoyOn} class:tog class:syncing={app.syncing} bind:this={homeEl}>
	<header class="rise">
		<Avatar photo={profile?.photo ?? null} name={fname} size={56} />
		<div class="who">
			<h1 class="sr">Home</h1>
			<p class="hello">{#key said}<span in:sayIn out:sayOut>{said}</span>{/key}</p>
			<p class="muted sub">
				{#if app.offline}
					{semLab} · Offline · grades from {timeAgo(app.cachedAt || snap.fetchedAt, clock)}
				{:else}
					{semLab} · synced {timeAgo(app.lastChecked || snap.fetchedAt, clock)}{#if nextSync} · next sync {nextSync}{/if} ·
					{#if app.canRefresh && app.syncError && !app.syncing}
						<span class="failed">Couldn't refresh</span> ·
						<button class="link refbtn" onclick={refresh}><Icon name="refresh" size={14} />Try again</button>
					{:else if app.canRefresh}
						<button class="link refbtn" onclick={refresh} disabled={app.syncing}>{#if app.syncing}<span class="spinner"></span> refreshing{:else}<Icon name="refresh" size={14} />refresh{/if}</button>
					{:else}<a class="link" href="/app/login">sign in</a>{/if}
				{/if}
			</p>
			{#if app.syncing}<div class="bar" aria-hidden="true" in:barIn out:barOut><Progress value={app.loadFraction} label={status} /></div>{/if}
		</div>
		{#if tmr}
			<div class="tleft" class:away={app.syncing} role="timer" aria-label={tmr.aria} aria-hidden={app.syncing}>
				<span class="cap">{tmr.cap}</span>
				<span class="num"><span class="mins">{#key tmr.left}<b in:rollMin={{ dir: -1 }} out:rollMin={{ dir: 1 }}>{tmr.left}</b>{/key}</span> {tmr.unit}</span>
				<span class="ends faint">{tmr.foot}</span>
				<span class="trk"><span style:width="{(tmr.frac * 100).toFixed(1)}%"></span></span>
			</div>
		{/if}
	</header>

	{#if snap.incomplete}
		<p class="notice rise">Some grades are still loading. <button class="link" onclick={refresh} disabled={app.syncing || app.offline}>Finish now</button></p>
	{/if}

	{#if awaiting && !snap.incomplete}
		<p class="notice rise">New semester data is loading. Grades show up here as your teachers enter them.</p>
	{/if}

	<section class="top stagger">
		<div class="card stats" class:incog={app.incognito}>
			<div class="statcol">
				<div class="avg grp">
					<!-- phone-only: room to show the current nine weeks beside the semester figure -->
					<div class="nwfig">
						<strong class="num" class:dc={nwHeadline != null} style:--i="0" style:--dc={dcol('nw')} data-decoy={dt('nw')} style:color={gradeColor(nwHeadline)}><CountUp value={nwHeadline} suffix="%" id="home:nw" /></strong>
						<span class="avgtext"><span class="cap">{nwLabel}</span></span>
					</div>
					{#if filling}<i class="skeleton avgsk"></i>{:else}<strong class="num" class:dc={headline != null} style:--i="0" style:--dc={gradeColor(headDecoy)} data-decoy={decoyOn ? `${headDecoy.toFixed(1)}%` : undefined} style:color={gradeColor(headline)}><CountUp value={headline} suffix="%" id="home:headline" /></strong>{/if}
					<span class="avgtext">
						<span class="cap">{headlineLabel}</span>
						{#if ranked != null && cumulative != null}<span class="second num">Cumulative <span class="dc" style:--i="1" style:--dc="var(--text-3)" data-decoy={decoyOn ? `${cumDecoy.toFixed(1)}%` : undefined}>{fmtPct(cumulative)}</span></span>{/if}
					</span>
				</div>
				<div class="mini">
					<div class="grp">{#if filling}<i class="skeleton minisk"></i>{:else}<b class="num" class:dc={weekAvg != null} style:--i="2" style:--dc={dcol('week')} data-decoy={dt('week')} style:color={gradeColor(weekAvg)}><CountUp value={weekAvg} suffix="%" id="home:week" /></b>{/if}<span>This week</span></div>
					<div>{#if filling}<i class="skeleton minisk"></i>{:else}<b class="num"><CountUp value={week.length} decimals={0} id="home:graded" /></b>{/if}<span>Graded</span></div>
					<div><b class="num"><CountUp value={daysLeft} decimals={0} fallback="–" id="home:days" /></b><span>Days left</span></div>
				</div>
				<div class="summary-ai" class:incog={app.incognito}><AiOverview {digest} /></div>
				<!-- phone-only: replaces .mini and .trendfull, see heroDelta/heroSpark -->
				<div class="herospark mobile-only grp">
					<span class="num herodelta" class:dc={heroDelta != null} style:--i="2" style:--dc={dcol('herodelta')} data-decoy={decoyOn ? `+${dnudge('herodelta').toFixed(1)} this grading period` : undefined} style:color={heroDeltaColor}>{#if heroDelta != null}{signed(heroDelta)} this grading period{/if}</span>
					{#if heroSpark}
						<span class="spark dc" style:--i="3">
							<svg width="64" height="22" viewBox="0 0 64 22" fill="none" aria-hidden="true">
								<polyline points={heroSpark} stroke={heroDeltaColor} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
							</svg>
							<svg class="dchart" width="64" height="22" viewBox="0 0 64 22" fill="none" aria-hidden="true">
								<polyline points={decoySpark} stroke={decoyOn ? dcol('herodelta') : 'var(--text-3)'} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
							</svg>
						</span>
					{/if}
				</div>
			</div>
			<div class="trendfull grp">
				<div class="row"><span class="cap">Trend</span>{#if trend.length}<b class="num" class:dc={trend.at(-1)?.percent != null} style:--i="3" style:--dc={gradeColor(headDecoy)} data-decoy={decoyOn ? `${headDecoy.toFixed(1)}%` : undefined} style:color={gradeColor(trend.at(-1)?.percent)}>{fmtPct(trend.at(-1)?.percent)}</b>{/if}</div>
				<div class="chart" class:dc={trend.length > 0} style:--i="4">
					<!-- wrapped so the incognito rules (scoped to this page) can reach it, a child component's own root never carries this page's scope class -->
					<div class="rchart"><OverallChart points={trend} /></div>
					<!-- same component in the same box, so the fake chart has exactly the real one's geometry -->
					{#if decoyOn && trend.length}<div class="dchart" aria-hidden="true"><OverallChart points={decoyTrend} /></div>{/if}
				</div>
			</div>
		</div>
	</section>

	<!-- phone-only: gpa/attendance/activity at a glance plus a plain class list, full breakdown is on the grades tab -->
	<section class="glance mobile-only stagger" class:nogpa={app.hideGpa}>
		{#if !app.hideGpa}
			<a href="/app/gpa" class="card glancecard" class:incog={app.incognito}>
				<span class="num big">{glanceGpa == null ? '–' : glanceGpa.toFixed(2)}</span>
				<span class="cap">GPA</span>
			</a>
		{/if}
		<a href="/app/attendance" class="card glancecard">
			<span class="num big" style:color={hasTotals && att!.totals.daysAbsent ? 'var(--warn)' : undefined}>{hasTotals ? att!.totals.daysAbsent ?? '–' : att ? fromDays.absent : '–'}</span>
			<span class="cap">Absences</span>
		</a>
		<a href="/app/activity" class="card glancecard">
			<span class="num big">{app.unread}</span>
			<span class="cap">New</span>
			{#if app.unread > 0}<span class="dotflag" aria-hidden="true"></span>{/if}
		</a>
	</section>

	<section class="cols stagger">
		<div class="card grades">
			<div class="row">
				<h2><span class="desk">{semHead} grades</span><span class="mobile-only">{mHead === semLab ? semHead : mHead} grades</span></h2>
				<a class="faint small desk" href="/app/grades">Every grading period <Icon name="arrow" size={13} /></a>
			</div>
			<div class="table">
				<div class="thead" aria-hidden="true" class:no-exam={!hasExam}>
					<span></span><span></span><span class="r">{cols.nw[0]}</span><span class="r">{cols.nw[1]}</span>{#if hasExam}<span class="r">Exam</span>{/if}<span class="r">Sem</span><span></span>
				</div>
				<div class="cascade" role="presentation" bind:this={cascadeEl} onpointerover={onHover} onpointermove={onHover} onpointerleave={onLeave} onfocusin={onFocusIn} onfocusout={onFocusOut}>
					<div class="rowhi" class:on={hi.on} class:snap={hi.snap} class:end={hi.end} class:ring={app.incognito} bind:this={hiEl} style:transform="translateY({hi.top}px)" style:height="{hi.height}px" aria-hidden="true">{#key hi.n}<i class="bar"></i>{/key}</div>
					{#each rows as r, ri (r.c.id)}
						{#if r.dc}<div class="dcrow" class:incog={app.incognito}>{@render trow(r, ri)}{@render dcEdit(r, 'd')}</div>{:else}{@render trow(r, ri)}{/if}
					{/each}
				</div>
			</div>
			<!-- phone-only: same rows as the table above with fewer columns -->
			<div class="mclasses mobile-only">
				{#each rows as r, ri (r.c.id)}
					{#if r.dc}<div class="dcrow" class:incog={app.incognito}>{@render mrow(r, ri)}{@render dcEdit(r, 'm')}</div>{:else}{@render mrow(r, ri)}{/if}
				{/each}
			</div>
		</div>

		<aside class="side stagger">

			{#if !app.hideGpa}
				<div class="card compact" class:incog={app.incognito}>
					<div class="row"><h2>GPA</h2><a class="faint small" href="/app/gpa">Details</a></div>
					<div class="gpas">
						<div><b class="num"><CountUp value={gpa.ranked.withCurrent ?? gpa.ranked.finished} decimals={2} duration={450} id="home:ranked" /></b><span>Ranked</span></div>
						<div><b class="num"><CountUp value={gpa.cumulative.withCurrent} decimals={2} duration={450} id="home:cumulative" /></b><span>Cumulative</span></div>
						<div><b class="num"><CountUp value={gpa.unweighted.withCurrent} decimals={2} duration={450} id="home:unweighted" /></b><span>Unweighted</span></div>
					</div>
				</div>
			{/if}

			<div class="card att-card compact">
				<div class="row"><h2>Attendance</h2><a class="faint small" href="/app/attendance">Details</a></div>
				{#if att}
					<div class="gpas">
						{#if hasTotals}
							<div><b class="num">{att.totals.daysAbsent ?? '–'}</b><span>Absent</span></div>
							<div><b class="num">{att.totals.daysUnexcused ?? '–'}</b><span>Unexcused</span></div>
							<div><b class="num">{att.totals.tardies ?? '–'}</b><span>Tardies</span></div>
						{:else}
							<div><b class="num">{fromDays.absent}</b><span>Absent</span></div>
							<div><b class="num">{fromDays.tardies}</b><span>Tardies</span></div>
							<div><b class="num">{fromDays.listed}</b><span>Days listed</span></div>
						{/if}
					</div>
					{#if lastAbsence}<p class="muted small">Latest: {lastAbsence.weekday} {lastAbsence.date.slice(5)} · {lastAbsence.marks.map((m) => `P${m.period} ${m.code}`).join(', ') || 'recorded'}</p>{/if}
				{:else}<p class="muted small">Attendance isn't loaded yet.</p>{/if}
			</div>


			<div class="card news">
				<div class="row">
					<h2>Recent activity</h2>
					{#if app.unread > 0}<a class="unread" href="/app/activity">{app.unread} unread</a>{/if}
				</div>
				{#if recent.length === 0}
					<p class="muted empty">Nothing yet. New grades, missing work and attendance changes show up here.</p>
				{:else}
					<ul class="preview" bind:this={previewEl}>
						{#each recentPreview as n, i (n.at + n.title + i)}
							{@const dr = decoyOf(n)}
							<!-- svelte-ignore a11y_no_noninteractive_tabindex -- role/tabindex/keydown all toggle together with courseId -->
							<li
								class:clickable={opensPage(n)}
								class:incog={app.incognito}
								style:--i={i}
								role={opensPage(n) ? 'link' : undefined}
								tabindex={opensPage(n) ? (i < tabbable ? 0 : -1) : undefined}
								onclick={(ev) => onRowClick(ev, n)}
								onkeydown={(ev) => onRowKeydown(ev, n)}
							>
								<span class="dot" class:up={(n.delta ?? 0) > 0.004} class:down={(n.delta ?? 0) < -0.004}></span>
								<span class="t"><strong>{n.title}</strong><span class="line">{#each dr.parts as g, gi (gi)}{#if g.n}<span class="blr dc" class:long={n.kind === 'missing'} data-decoy={decoyOn ? g.d : undefined} style:--dc="var(--text-2)">{g.t}</span>{:else}{g.t}{/if}{/each}</span></span>
								<span class="chipcell">{#if moved(n)}<em class="chip dc" class:up={(n.delta ?? 0) > 0.004} class:down={(n.delta ?? 0) < -0.004} data-decoy={decoyOn ? (dr.chip ?? undefined) : undefined} style:--dc="var(--text-2)">{signed(n.delta)}</em>{/if}</span>
								<span class="when faint">{timeAgo(n.at, clock)}</span>
							</li>
						{/each}
					</ul>
					<a class="btn all" href="/app/activity"
						>{scrolls && recent.length > recentPreview.length ? `${recent.length - recentPreview.length} more` : 'All activity'}
						<Icon name="arrow" size={15} /></a
					>
				{/if}
			</div>
		</aside>
	</section>

</div>

<style>
	/* straight after sign-in the cards are already in place under the page that fell away, only what's inside them rises */
	.arrive :global(.stagger > *) { animation: none; }
	.arrive :global(.cascade > *) { animation: none; }
	.arrive :global(.stagger > .card > *) { animation: rise 0.5s 0.08s cubic-bezier(0.2, 0.7, 0.2, 1) both; }
	.arrive :global(.stagger > .card > :nth-child(2)) { animation-delay: 0.14s; }
	.arrive :global(.stagger > .card > :nth-child(n + 3)) { animation-delay: 0.2s; }
	/* 78px = shell + page padding from +layout.svelte .shell/main */
	.home { display: flex; flex-direction: column; gap: 10px; height: calc(100dvh - 78px); min-width: 0; min-height: 0; overflow: hidden; }
	header { position: relative; display: flex; align-items: center; gap: 14px; }
	/* the avatar's ring is a box-shadow 3px outside its box, .home's overflow (and the shell's clip on a phone) cut it at the top and left edges */
	header > :global(.avatar) { margin: 3px; }
	.who { flex: 1; min-width: 0; }
	.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
	.hello { position: relative; margin: 0; font-size: var(--fs-lg); font-weight: 600; line-height: 1.2; letter-spacing: var(--ls-lg); text-wrap: balance; }
	.hello span { display: block; }
	.sub { margin: 3px 0 0; font-size: var(--fs-sm); display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
	/* out of flow so starting a refresh never pushes the cards down */
	.bar { position: absolute; top: 50%; right: 44px; width: min(260px, 40%); transform: translateY(-50%); transition: translate 0.6s cubic-bezier(0.34, 1.7, 0.5, 1); }
	.link { background: none; border: 0; padding: 0; cursor: pointer; color: inherit; font: inherit; text-decoration: underline; text-underline-offset: 2px; display: inline-flex; gap: 6px; align-items: center; }
	.refbtn :global(svg) { display: none; }
	.failed { color: var(--warn); }
	.small { font-size: var(--fs-sm); }
	/* desktop only, hidden on a phone below */
	/* clears the collapsed corner buttons, 37px wide at 14px inset */
	.tleft { flex: none; margin-right: 44px; display: flex; flex-direction: column; gap: 3px; align-items: flex-end; min-width: 150px; max-width: 260px; transition: transform 0.6s cubic-bezier(0.34, 1.7, 0.5, 1), opacity 0.26s ease 0.16s, translate 0.26s ease 0.16s; }
	/* stays in flow so the header keeps its height through a sync */
	.tleft.away { opacity: 0; translate: 0 -8px; transition-delay: 0s; }
	:global(body:has([data-corner='incognito']:is(:hover, .hot, :focus-visible))) .tleft { transform: translateX(-59px); }
	:global(body:has([data-corner='incognito']:is(:hover, .hot, :focus-visible))) .bar { translate: -59px 0; }
	:global(body:has([data-corner='feedback']:is(:hover, .hot, :focus-visible))) .tleft { transform: translateX(-61px); }
	:global(body:has([data-corner='feedback']:is(:hover, .hot, :focus-visible))) .bar { translate: -61px 0; }
	:global(:root[data-motion='reduce']) .tleft, :global(:root[data-motion='reduce']) .bar { transition: none; }
	.tleft .cap { font-size: var(--fs-sm); max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.tleft .num { font-size: var(--fs-sm); color: var(--text-2); }
	.tleft .ends { font-size: var(--fs-sm); margin-top: -2px; }
	.mins { display: inline-grid; justify-items: end; min-width: 2ch; font-size: var(--fs-md); }
	.mins b { grid-area: 1 / 1; font-weight: 650; color: var(--text); }
	.trk { align-self: stretch; height: 3px; border-radius: 999px; background: var(--surface-2); overflow: hidden; }
	.trk span { display: block; height: 100%; border-radius: inherit; background: var(--text-3); transition: width 1s linear; }
	.notice { margin: 0; padding: 10px 14px; border-radius: var(--radius-md); background: var(--surface-2); border: 1px solid var(--border); font-size: var(--fs-base); }

	/* home's cards only, scoped css keeps it off other pages */
	/* --spot-x/--spot-y default to centered so a card never looks off before the pointer arrives */
	.card {
		position: relative;
		isolation: isolate;
	}
	/* padding/mask pair confines the gradient to a 1.5px ring (content-box xor border-box) */
	.card:global(.spotlit)::before {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
		padding: 1.5px;
		background: radial-gradient(260px circle at var(--spot-x, 50%) var(--spot-y, 50%), var(--text), transparent 70%);
		-webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
		-webkit-mask-composite: xor;
		mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
		mask-composite: exclude;
		pointer-events: none;
		opacity: 0;
		transition: opacity 0.25s ease;
	}
	.card:global(.spot-on)::before {
		opacity: 0.6;
		transition-duration: 0.2s;
	}
	/* the grades card's right edge drew thinner than the rest, so its ring reaches 1px past the box on that side only */
	.grades:global(.spotlit)::before {
		right: -1px;
		padding-right: 2.5px;
	}
	:global(:root[data-motion='reduce']) .card:global(.spotlit)::before {
		transition: none;
	}
	:global(:root[data-motion='reduce']) .r,
	:global(:root[data-motion='reduce']) .mgrade,
	:global(:root[data-motion='reduce']) .mtrend,
	:global(:root[data-motion='reduce']) .avg strong,
	:global(:root[data-motion='reduce']) .second,
	:global(:root[data-motion='reduce']) .mini,
	:global(:root[data-motion='reduce']) .herodelta,
	:global(:root[data-motion='reduce']) .trendfull .row .num,
	:global(:root[data-motion='reduce']) .trendfull .chart,
	:global(:root[data-motion='reduce']) .gpas b,
	:global(:root[data-motion='reduce']) .glancecard .big {
		transition: none;
	}

	.news li.clickable { margin: 0 -10px; padding-left: 10px; padding-right: 10px; border-radius: var(--radius-md); cursor: pointer; transition: background-color 0.2s ease; }
	.news li.clickable:hover, .news li.clickable:focus-visible { background: var(--surface-2); }
	.news li.clickable:focus-visible { outline: 2px solid var(--text-3); outline-offset: -2px; }

	/* with decoys on the up/down tint goes neutral so blur doesn't leak direction */
	.dcon .news li.incog:not(:is(:hover, :focus, :focus-within, :active)) .chip { color: var(--text-2) !important; }
	.dcon .news li.incog:not(:is(:hover, :focus, :focus-within, :active)) .dot { background: var(--text-3); box-shadow: none; }
	.chip.dc, .blr.dc { display: inline-block; }
	.chip.dc::after, .blr.dc::after { justify-content: center; }
	.blr.dc.long::after { justify-content: flex-start; }
	.chip { font-style: normal; font-size: var(--fs-sm); font-weight: 650; color: var(--text-2); font-variant-numeric: tabular-nums; }
	.chip.up { color: var(--good); }
	.chip.down { color: var(--bad); }

	.top { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; }
	/* trend takes the full card height as its own column beside the stats */
	/* each .grp (headline, week average, trend with its chart) unblurs on its own hover or focus, not the whole card */
	.stats { padding: 13px 20px; display: flex; align-items: stretch; gap: 22px; }
	.statcol { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: space-between; gap: 8px; }
	.avg { display: flex; align-items: center; gap: 12px; }
	.nwfig { display: none; }
	.avg strong { font-size: var(--fs-xl); font-weight: 700; letter-spacing: -0.03em; line-height: 1; transition: filter 0.2s ease; }
	.avgtext { display: flex; flex-direction: column; min-width: 0; }
	.cap { color: var(--text-2); font-size: var(--fs-sm); }
	.second { color: var(--text-3); font-size: var(--fs-sm); transition: filter 0.2s ease; }
	.mini { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; border-top: 1px solid var(--border); padding-top: 8px; transition: filter 0.2s ease; }
	.mini b, .gpas b { font-size: var(--fs-md); font-weight: 650; display: block; transition: filter 0.2s ease; }
	.mini span, .gpas span { color: var(--text-3); font-size: var(--fs-sm); }
	/* incognito blurs the overview like the other figures, hover or focus reveals */
	.summary-ai { transition: filter 0.2s ease; }
	.summary-ai.incog:not(:is(:hover, :focus-within)) { filter: blur(7px); }
	.summary-ai :global(.ai) { margin-top: 0; padding-top: 6px; }
	.trendfull { flex: 1; min-width: 0; max-width: 420px; display: flex; flex-direction: column; border-left: 1px solid var(--border); padding-left: 22px; }
	.trendfull .row { margin-bottom: 4px; }
		.trendfull .chart { flex: 1; min-height: 0; }

	.row { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
	/* only the list scrolls so the "all activity" link stays at the bottom */
	.news { padding: 12px 18px 12px; display: flex; flex-direction: column; overflow-y: hidden; }
	.news ul { list-style: none; margin: 0; padding: 0; }
	/* 4px top is the old 3px plus the 1px border the divider used to take */
	.news li { position: relative; display: grid; grid-template-columns: 10px minmax(0, 1fr) auto auto; gap: 10px; align-items: center; padding: 4px 0 3px; }
	/* divider is its own line, not border-top: a border follows the clickable rows' rounded corners and bent at both ends */
	.news li::before { content: ''; position: absolute; top: 0; left: 0; right: 0; height: 1px; background: var(--border); pointer-events: none; }
	/* clickable rows overhang 10px each side, pull the line back in to the content edge */
	.news li.clickable::before { left: 10px; right: 10px; }
	.news li:first-child::before { display: none; }
	.dot { width: 8px; height: 8px; border-radius: 50%; background: var(--text-3); }
	.dot.up { background: var(--good); box-shadow: 0 0 0 4px color-mix(in srgb, var(--good) 18%, transparent); }
	.dot.down { background: var(--bad); box-shadow: 0 0 0 4px color-mix(in srgb, var(--bad) 18%, transparent); }
	.t { display: flex; flex-direction: column; min-width: 0; }
	.t strong { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.line { color: var(--text-2); font-size: var(--fs-base); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.when { font-size: var(--fs-sm); white-space: nowrap; }
	.unread { font-size: var(--fs-sm); padding: 3px 10px; border-radius: 999px; background: var(--accent); color: var(--accent-text); animation: pop 0.4s ease both; }
	.empty { margin: 12px 0 18px; }

	/* 10px of room each side (taken back by the margins) is exactly the clickable rows' -10px overhang, so nothing pokes out sideways */
	/* clip, not hidden: hidden is still a scroll container, focusing a row scrolled it sideways to show the overhang and shaved the dot off the left */
	/* own rule so `.news ul` (reset margin and padding, more specific) can't zero the room, which made the clip edge cut the dot's ring */
	.news ul.preview { margin: 0 -10px; padding: 0 10px; }
	.preview { list-style: none; flex: 1; min-height: 0; overflow: clip; }
	/* same conditions as SCROLL_MQ, flipped */
	@media (min-width: 1101px) and (min-height: 761px) {
		.news ul.preview {
			-webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 36px), transparent);
			mask-image: linear-gradient(to bottom, #000 calc(100% - 36px), transparent);
		}
	}
	.all { margin-top: 8px; width: 100%; justify-content: center; padding: 6px 12px; font-size: var(--fs-sm); background: var(--surface-2); }
	.all:hover { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }

	/* default stretch (no align-items: start) is what matches grades and side card heights */
	.cols { display: grid; grid-template-columns: minmax(0, 1fr) 330px; gap: 14px; flex: 1; min-height: 0; }
	.grades { display: flex; flex-direction: column; min-height: 0; padding-top: 16px; padding-bottom: 18px; }
	.table { min-width: 620px; margin-top: 4px; flex: 1; min-height: 0; display: flex; flex-direction: column; overflow-x: auto; }
	.table .thead { flex: none; }
	/* rows flex-grow into spare room when there are few courses, shrink back when there's none */
	.table .cascade { position: relative; flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; }
	.thead, .trow { display: grid; grid-template-columns: 34px minmax(0, 1fr) 82px 82px 82px 100px 22px; gap: 12px; align-items: center; }
	/* exam column dropped: one fewer 82px track, semcell/go shift down a column */
	.thead.no-exam, .trow.no-exam { grid-template-columns: 34px minmax(0, 1fr) 82px 82px 100px 22px; }
	.trow.no-exam .semcell { grid-column: 5; }
	.trow.no-exam .go { grid-column: 6; }
	.thead { font-size: var(--fs-sm); color: var(--text-3); padding: 0 10px 8px; }
	.trow { position: relative; z-index: 1; flex: 1 1 auto; padding: 10px; border-radius: var(--radius-md); transition: background-color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease; }
	/* shared hover highlight, same as the grades tab's, fill/shadow/accent bar glide together */
	.rowhi { position: absolute; left: 0; right: 0; top: 0; z-index: 0; border-radius: var(--radius-md); background: var(--surface-2); box-shadow: 0 8px 20px rgb(0 0 0 / 0.14); opacity: 0; pointer-events: none; animation: none; transition: transform 0.35s cubic-bezier(0.3, 1.25, 0.5, 1), height 0.35s cubic-bezier(0.3, 1.25, 0.5, 1), opacity 0.18s ease; }
	.rowhi.on { opacity: 1; }
	/* faint inset ring so it reads as a pane, incognito only */
	.rowhi.ring { box-shadow: inset 0 0 0 1px var(--border), 0 8px 20px rgb(0 0 0 / 0.14); }
	/* the spring overshoots, past the last row it briefly grows the list and flashes a scrollbar */
	.rowhi.end { transition-timing-function: cubic-bezier(0.2, 0.8, 0.3, 1), cubic-bezier(0.2, 0.8, 0.3, 1), ease; }
	.rowhi.snap { transition: opacity 0.18s ease; }
	.rowhi .bar { position: absolute; left: 1px; top: 6px; bottom: 6px; width: 3px; border-radius: 3px; background: var(--accent); animation: baropen 0.25s cubic-bezier(0.3, 1.4, 0.5, 1) both; }
	@keyframes baropen { from { opacity: 0; transform: scaleY(0.35); } to { opacity: 1; transform: scaleY(1); } }
	.trow:focus-visible { outline: 2px solid var(--text-3); outline-offset: -2px; }
	:global(:root[data-motion='reduce']) .rowhi { transition: opacity 0.12s ease; }
	.per { grid-column: 1; display: grid; place-items: center; width: 30px; height: 30px; border-radius: var(--radius-sm); background: var(--surface-2); color: var(--text-2); font-size: var(--fs-sm); font-weight: 650; font-variant-numeric: tabular-nums; }
	.name { grid-column: 2; min-width: 0; font-size: var(--fs-md); font-weight: 500; }
	.examcell { grid-column: 5; }
	.go { grid-column: 7; display: grid; place-items: center; color: var(--text); opacity: 0; transform: translateX(-4px); transition: opacity 0.2s ease, transform 0.2s ease; }
	.trow:focus-visible .go { opacity: 1; transform: none; }
	@media (hover: hover) { .trow:hover .go { opacity: 1; transform: none; } }
	/* incognito decoys. .dc marks anything that hides, data-decoy is the fake text and --dc its colour (both set per element in markup) */
	/* hidden = blurred; with decoys on (.dcon) the real content also fades out and the decoy fades in, widths never change */
	/* .alt is a decoy that needs real markup (letter next to percent), laid over the real cell with the same flex layout */
	/* color is !important only to beat the inline grade colour, and only while hidden so reveal can transition */
	.home .dc { position: relative; transition: filter 0.2s ease, color 0.2s ease; }
	.home .dc > * { transition: opacity 0.2s ease; }
	.dc[data-decoy]::after {
		content: attr(data-decoy);
		content: attr(data-decoy) / '';
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		white-space: nowrap;
		color: var(--dc);
		opacity: 0;
		pointer-events: none;
		transition: opacity 0.2s ease;
	}
	.r.dc::after, .mtrend.dc::after, .dcedit.dc::after { justify-content: flex-end; }
	.second .dc { display: inline-block; }
	.alt { position: absolute; inset: 0; display: flex; align-items: center; justify-content: flex-end; gap: 10px; font-size: inherit; color: var(--dc); opacity: 0; pointer-events: none; }
	.mgrade .alt { flex-direction: column; align-items: flex-end; justify-content: center; gap: 2px; }
	.rchart { position: absolute; inset: 0; }
	.dchart { position: absolute; inset: 0; opacity: 0; pointer-events: none; }
	:is(.trow, .mrow, .news li, .dcrow).incog:not(:is(:hover, :focus, :focus-within, :active)) .dc,
	.stats.incog .grp:not(:is(:hover, :focus-within)) .dc {
		filter: blur(7px);
	}
	.dcon :is(.trow, .mrow, .news li, .dcrow).incog:not(:is(:hover, :focus, :focus-within, :active)) .dc,
	.dcon .stats.incog .grp:not(:is(:hover, :focus-within)) .dc {
		color: transparent !important;
	}
	.dcon :is(.trow, .mrow, .news li, .dcrow).incog:not(:is(:hover, :focus, :focus-within, :active)) .dc[data-decoy]::after,
	.dcon .stats.incog .grp:not(:is(:hover, :focus-within)) .dc[data-decoy]::after,
	.dcon :is(.trow, .mrow, .news li, .dcrow).incog:not(:is(:hover, :focus, :focus-within, :active)) .alt,
	.dcon .stats.incog .grp:not(:is(:hover, :focus-within)) .dchart {
		opacity: 1;
	}
	.dcon :is(.trow, .mrow, .news li, .dcrow).incog:not(:is(:hover, :focus, :focus-within, :active)) .dc > :not(.alt, .dchart),
	.dcon .stats.incog .grp:not(:is(:hover, :focus-within)) .dc > :not(.alt, .dchart) {
		opacity: 0;
	}
	.stats.incog .grp:not(:is(:hover, :focus-within)) .spark .dchart { opacity: 1; }
	.stats.incog .grp:not(:is(:hover, :focus-within)) .spark > :not(.dchart) { opacity: 0; }
	/* turning incognito on or off: blur settles over half a second while the two layers cross-fade, rows start a beat apart (--i is the row or figure index) */
	.home.tog .dc,
	.home.tog .dc::after,
	.home.tog .dc > * {
		transition-duration: 0.55s;
		transition-timing-function: cubic-bezier(0.25, 0.8, 0.3, 1);
		transition-delay: calc(var(--i, 0) * 40ms);
	}
	.home.tog .dc::after { transition-delay: calc(var(--i, 0) * 40ms + 90ms); }
	:global(:root[data-motion='reduce']) .home .dc, :global(:root[data-motion='reduce']) .home .dc > *, :global(:root[data-motion='reduce']) .dc::after { transition: none; }
	/* the gpa figures are the real numbers, plainly blurred, no decoy */
	.compact.incog:not(:is(:hover, :focus-within)) .gpas b { filter: blur(6px); }
	.glancecard.incog:not(:is(:hover, :focus-visible, :active)) .big { filter: blur(6px); }
	.r { text-align: right; transition: filter 0.2s ease; }
	.sm { font-size: var(--fs-base); }
	/* center, not baseline: the letter is much smaller than the percent and floated above its center */
	.semcell { grid-column: 6; display: flex; align-items: center; justify-content: flex-end; gap: 10px; }
	.semcell b { font-size: var(--fs-lg); }
	.semcell i { font-style: normal; font-weight: 700; font-size: var(--fs-sm); width: 1ch; }
	.avgsk { display: block; width: 140px; height: 34px; border-radius: var(--radius-md); }
	.minisk { display: block; width: 54px; height: 20px; margin-bottom: 4px; }
	.skeleton.cell { display: inline-block; width: 48px; height: 13px; vertical-align: middle; }
	.skeleton.cell.wide { width: 70px; }
	.tag { font-style: normal; font-size: var(--fs-sm); margin-left: 8px; color: var(--text-3); }
	.tag.miss { color: var(--bad); }
	/* a button can't sit inside the row's link, so it's a sibling laid over the empty grade cell (row padding + go column + gap) */
	.dcrow { display: grid; flex: 1 1 auto; }
	.dcrow > * { grid-area: 1 / 1; }
	.dcslot { position: relative; z-index: 2; align-self: center; justify-self: end; display: flex; justify-content: flex-end; }
	/* same columns and padding as .trow, so each editor lands over its cell */
	.dcgrid { position: relative; z-index: 2; display: grid; grid-template-columns: 34px minmax(0, 1fr) 82px 82px 82px 100px 22px; gap: 12px; align-items: center; padding: 10px; pointer-events: none; }
	.dcgrid.no-exam { grid-template-columns: 34px minmax(0, 1fr) 82px 82px 100px 22px; }
	.dcgrid > * { pointer-events: auto; }
	.dcslot.d { width: 100%; }
	.dcslot.d.nw .dcedit { margin-right: 0; }
	.dcslot.d.nw .dcedit b { font-size: var(--fs-base); font-weight: 500; }
	.dcslot.m { width: 72px; margin-right: 52px; }
	.dcgap { width: 72px; }
	.dcedit {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 10px;
		margin-right: -6px;
		padding: 4px 6px;
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: inherit;
		font: inherit;
		cursor: pointer;
		transition: background-color 0.2s ease, filter 0.2s ease;
	}
	.dcedit:hover { background: var(--surface-2); }
	.dcedit:focus-visible { outline: 2px solid var(--text-3); outline-offset: 0; }
	.dcedit b { font-size: var(--fs-lg); text-decoration: underline dashed var(--text-3) 1px; text-underline-offset: 4px; }
	.dcedit i { font-style: normal; font-weight: 700; font-size: var(--fs-sm); width: 1ch; }
	.dcadd { font-size: var(--fs-sm); color: var(--text-3); text-decoration: underline dashed 1px; text-underline-offset: 4px; }
	.dcslot.m .dcedit { flex-direction: column; align-items: flex-end; gap: 1px; }
	.dcslot.m .dcedit b { font-size: var(--fs-base); font-weight: 700; }
	.dcslot.m small { font-size: var(--fs-sm); }
	.dcin { width: 100%; min-width: 0; padding: 4px 8px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface-2); color: var(--text); font: inherit; text-align: right; }
	/* under 16px ios zooms the page on focus */
	.dcslot.m .dcin { font-size: var(--fs-md); }
	.dcin:focus { outline: 2px solid var(--text-3); outline-offset: 0; }
	.dcin.bad { border-color: var(--bad); }

	/* recent activity stretches to fill the column, matching the grades table's height */
	.side { display: flex; flex-direction: column; gap: 10px; min-height: 0; }
	/* overflow-x:hidden is deliberate: a non-visible overflow-y makes overflow-x compute to auto, so a sub-pixel overflow drew a scrollbar */
	.side > .card { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; }
	.gpas { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-top: 10px; }
	.side > .compact { flex: none; }
	.side > .compact { padding: 10px 14px; }
	.compact h2 { font-size: var(--fs-base); line-height: 1.2; }
	.compact .gpas { gap: 6px; margin-top: 6px; }
	.compact .gpas b { font-size: var(--fs-base); line-height: 1.2; }
	.compact .gpas span { font-size: var(--fs-sm); line-height: 1.2; }
	.compact .small { margin: 6px 0 0; line-height: 1.35; }
	.chart { position: relative; }
	.chart :global(svg) { position: absolute; inset: 0; }

	@media (max-width: 1100px) {
		.cols { grid-template-columns: minmax(0, 1fr); }
		.home { height: auto; min-height: 0; overflow: visible; }
		.table { overflow-x: visible; }
		.table .cascade { overflow-y: visible; }
		/* no fixed height to share out, so don't force an inner scrollbar on a list already capped to SCROLL_NEWS */
		.side > .card { overflow-y: visible; }
		.preview { overflow-x: clip; overflow-y: visible; }
	}
	@media (max-height: 760px) and (min-width: 1101px) {
		.home { height: auto; overflow: visible; }
		.table .cascade { overflow-y: visible; }
		.side > .card { overflow-y: visible; }
		.preview { overflow-x: clip; overflow-y: visible; }
	}
	.mobile-only { display: none; }

	.glance { display: none; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
	.glance.nogpa { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	.glancecard { position: relative; min-width: 0; padding: 16px 10px; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 7px; }
	.glancecard .big { font-size: var(--fs-lg); font-weight: 700; transition: filter 0.2s ease; }
	.glancecard .cap { max-width: 100%; color: var(--text-3); font-size: var(--fs-sm); letter-spacing: 0.01em; overflow-wrap: anywhere; }
	.dotflag { position: absolute; top: 13px; right: 13px; width: 6px; height: 6px; border-radius: 999px; background: var(--bad); }

	/* no display here: .mclasses has .mobile-only, redeclaring it would win by source order and defeat the toggle */
	.mclasses { flex-direction: column; }
	.mrow { display: flex; align-items: center; gap: 14px; padding: 16px 2px; }
	.mclasses > * + * { border-top: 1px solid var(--border); }
	.mname { flex: 1 1 auto; min-width: 0; }
	.mtitle { display: block; font-size: var(--fs-base); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.mgrade { flex: none; display: flex; flex-direction: column; align-items: flex-end; gap: 2px; transition: filter 0.2s ease; }
	.mgrade span { font-size: var(--fs-base); font-weight: 700; }
	.mtrend { flex: none; width: 36px; text-align: right; font-size: var(--fs-sm); font-weight: 700; transition: filter 0.2s ease; }

	.herospark { align-items: center; gap: 10px; border-top: 1px solid var(--border); padding-top: 12px; }
	.herodelta { font-size: var(--fs-sm); font-weight: 700; transition: filter 0.2s ease; }
	.spark { display: block; width: 64px; height: 22px; margin-left: auto; flex: none; }
	.spark svg { display: block; }

	@media (max-width: 760px) {
		.att-card { display: none; }
		.tleft { display: none; }
		.side > .compact { display: none; }
		/* no room on a phone for a one-line summary on top of the hero */
		.summary-ai { display: none; }
		.nwfig { display: flex; align-items: center; gap: 7px; padding-right: 14px; margin-right: 2px; border-right: 1px solid var(--border); }
		.stats { flex-direction: column; gap: 14px; padding: 13px 16px; }
		.avg { flex-wrap: wrap; row-gap: 6px; }
		.avg > .avgtext { flex: 1 0 100%; flex-flow: row wrap; column-gap: 12px; }
		/* no room on a phone, .herospark replaces both */
		.mini { display: none; }
		.trendfull { display: none; }
		.mobile-only { display: flex; }
		.desk { display: none; }
		.glance { display: grid; }
		/* dense table gives way to .mclasses, like the grades tab dropping its switcher here */
		.table { display: none; }
		header { flex-wrap: wrap; }
		/* pull-to-refresh is off (overscroll-behavior), so this is the phone's refresh control */
		.refbtn { position: relative; padding: 4px 10px; border: 1px solid var(--border); border-radius: 999px; background: var(--surface-2); color: var(--text); text-decoration: none; }
		.refbtn::after { content: ''; position: absolute; inset: -8px -4px; }
		.refbtn :global(svg) { display: block; }
		/* no empty side on a phone, so it hugs the header's bottom edge, label dropped */
		.bar { top: auto; bottom: -8px; left: 0; right: 0; width: auto; transform: none; transform-origin: left; }
		.bar :global(.label) { display: none; }
		.bar :global([role='progressbar'] > div) { animation: shimmer 1.6s linear infinite, sweep 1.5s cubic-bezier(0.32, 0.72, 0, 1) infinite alternate; }
		.home.syncing .stats::after {
			content: '';
			position: absolute;
			inset: 0;
			border-radius: inherit;
			background: linear-gradient(105deg, transparent 35%, color-mix(in srgb, var(--text) 7%, transparent) 50%, transparent 65%) 0 0 / 200% 100%;
			pointer-events: none;
			animation: shimmer 2.2s linear infinite;
		}
		.home.syncing .mgrade { animation: breathe 1.8s ease-in-out infinite; animation-delay: calc(var(--i, 0) * 90ms); }
		@keyframes sweep { from { transform: translateX(-70%); } to { transform: translateX(70%); } }
		@keyframes breathe { 0%, 100% { opacity: 1; } 50% { opacity: 0.55; } }
		.avg strong { font-size: clamp(1.5rem, 7.5vw, 1.9rem); }
		.news li { grid-template-columns: 10px minmax(0, 1fr) auto; }
		.news .when { display: none; }
	}
	:global(:root[data-motion='reduce']) .bar :global([role='progressbar'] > div), :global(:root[data-motion='reduce']) .home.syncing .mgrade { animation: none; }
	:global(:root[data-motion='reduce']) .home.syncing .stats::after { display: none; }
</style>
