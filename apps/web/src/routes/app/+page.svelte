<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import {
		PLANO_GPA_CONFIG as CFG,
		briefEvent,
		computeGpaReport,
		currentGpaCourses,
		priorGpaCourses,
		schoolYearOf,
		type Brief,
		type ChangeSet
	} from '@skylight/core';
	import { tick, untrack } from 'svelte';
	import { gotoApp } from '$lib/navigate';
	import AiOverview from '$lib/components/AiOverview.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import { openCourseSheet } from '$lib/components/ClassDetailSheet.svelte';
	import CountUp from '$lib/components/CountUp.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import OverallChart from '$lib/components/OverallChart.svelte';
	import Progress from '$lib/components/Progress.svelte';
	import { gradeColor, letter } from '$lib/color';
	import { greeting } from '$lib/greetings';
	import { rotateStatus } from '$lib/messages';
	import { app } from '$lib/state.svelte';
	import {
		SEMESTER_COLUMNS,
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
		timeAgo,
		untilLabel,
		visibleCourses,
		type Semester
	} from '$lib/derive';

	const snap = $derived(app.snapshot!);
	const today = isoToday();
	const profile = $derived(snap.profile ?? null);
	const fname = $derived(profile ? `${profile.firstName} ${profile.lastName}`.trim() : '');

	const sem = $derived<Semester>(currentSemester(snap));
	const cols = $derived(SEMESTER_COLUMNS[sem]);

	const rows = $derived(
		visibleCourses(snap)
			.map((c) => ({
				c,
				period: coursePeriod(snap, c),
				nw: cols.nw.map((p) => courseGrade(c, p, app.whatIf[c.id])),
				exam: c.grid[cols.exam]?.percent ?? null,
				sem: courseGrade(c, sem, app.whatIf[c.id])
			}))
			.sort((a, b) => (a.period ? Number(a.period.split('/')[0]) : 99) - (b.period ? Number(b.period.split('/')[0]) : 99))
	);

	// opens in the real grades tab instead of the sheet, so there's one canonical place courses open from
	async function openInGrades(e: MouseEvent, id: string) {
		if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
		e.preventDefault();
		await gotoApp(location.hostname, '/app/grades');
		openCourseSheet(id);
	}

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
	const headlineLabel = $derived(ranked == null ? 'Cumulative average' : `Ranked classes · ${cols.label}`);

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

	type Row = Brief & { at: string; courseId: string | null; period: string | null; assignmentIds: string[] };

	const rowsOf = (set: ChangeSet): Row[] =>
		set.events.map((e) => ({
			at: set.at,
			...briefEvent(e),
			courseId: e.type === 'grade' || e.type === 'missing' ? e.courseId : null,
			period: e.type === 'grade' ? e.period : null,
			assignmentIds: e.type === 'grade' ? e.items.map((it) => it.id) : []
		}));

	const signed = (d: number | null) => (d == null ? '' : `${d > 0.004 ? '+' : d < -0.004 ? '−' : '±'}${Math.abs(d).toFixed(1)}`);
	const moved = (r: Row) => r.before != null && r.after != null;
	// splits a change line so incognito blurs only the numbers, anchored to describe.ts wording so "Quiz 4" stays put
	const NUMS = /^(\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?)(?= on | missing| grades| new grades)|(?<=re-scored )\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?|(?<= → )\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?$|(?<=was )\d+$/g;
	function numParts(r: Row): Array<{ t: string; n: boolean }> {
		if (r.kind !== 'grade' && r.kind !== 'missing') return [{ t: r.line, n: false }];
		const out: Array<{ t: string; n: boolean }> = [];
		let at = 0;
		for (const m of r.line.matchAll(NUMS)) {
			if (m.index > at) out.push({ t: r.line.slice(at, m.index), n: false });
			out.push({ t: m[0], n: true });
			at = m.index + m[0].length;
		}
		if (at < r.line.length) out.push({ t: r.line.slice(at), n: false });
		return out;
	}

	// row that points at a real course: open grades on the period it happened in, highlight the changed items
	async function goToCourse(row: Row) {
		if (!row.courseId) return;
		await gotoApp(location.hostname, '/app/grades');
		openCourseSheet(row.courseId, row.period ? { period: row.period, assignmentIds: row.assignmentIds } : undefined);
	}
	function onRowClick(ev: MouseEvent, row: Row) {
		if (!row.courseId || ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
		ev.preventDefault();
		void goToCourse(row);
	}
	function onRowKeydown(ev: KeyboardEvent, row: Row) {
		if (!row.courseId || (ev.key !== 'Enter' && ev.key !== ' ')) return;
		ev.preventDefault();
		void goToCourse(row);
	}

	const news = $derived(app.activity.flatMap(rowsOf).slice(0, 6));

	const recent = $derived.by(() => {
		const items: Row[] = [];
		for (const c of snap.courses) {
			for (const p of Object.values(c.periods)) {
				for (const a of p.assignments) {
					if (!a.dueDate || a.earned == null || a.possible == null || a.possible <= 0 || a.noCount) continue;
					items.push({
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
	// rows that fit the card's measured height, a flat 6 left tall displays empty or leaned on the inner scroll
	let newsUl = $state<HTMLUListElement | null>(null);
	let fit = $state(6);
	$effect(() => {
		const ul = newsUl;
		if (!ul) return;
		const ro = new ResizeObserver(() => {
			const row = ul.querySelector('li');
			// first row skips its border-top, borrow one from a later row for the measurement
			const rowH = row ? row.getBoundingClientRect().height + 1 : 34;
			fit = Math.max(3, Math.floor(ul.clientHeight / rowH));
		});
		ro.observe(ul);
		return () => ro.disconnect();
	});
	const recentPreview = $derived(recent.slice(0, fit));

	const att = $derived(snap.attendance);
	const lastAbsence = $derived(att?.days[0] ?? null);
	const hasTotals = $derived(!!att && Object.values(att.totals).some((v) => v != null));

	const gpa = $derived(
		computeGpaReport(
			currentGpaCourses(snap, today),
			snap.academicHistory ? priorGpaCourses(snap.academicHistory, schoolYearOf(today)) : []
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

	const digest = $derived(
		buildDigest(cols.label, rows.map((r) => ({ name: r.c.name, sem: r.sem })), news.slice(0, 5).map((n) => `${n.title}: ${n.line}`), cumulative)
	);

	const filling = $derived(app.syncing && !!snap.incomplete);

	let status = $state('');
	$effect(() => {
		if (!app.syncing) {
			status = '';
			return;
		}
		return rotateStatus((line) => (status = line));
	});

	// rolled once per visit, not reactive, so the greeting doesn't change while you look at it
	const now = new Date();
	// ticks every 30s so the next-sync countdown stays current
	let clock = $state(Date.now());
	$effect(() => {
		const t = setInterval(() => (clock = Date.now()), 30_000);
		return () => clearInterval(t);
	});
	const nextSync = $derived(app.autoCheck && app.nextCheckAt ? untilLabel(app.nextCheckAt, clock) : '');
	const roll = Math.random();
	const hello = $derived(greeting(profile?.firstName ?? '', now, () => roll));

	async function refresh() {
		try {
			await app.sync();
		} catch (e) {
			app.syncError = e instanceof Error ? e.message : 'Refresh failed.';
		}
	}

	// cursor spotlight + tiny tilt for home's cards, read by the .card rules below
	// every card within SPOT_REACH glows so it spills into neighbours, listener is on document to follow the pointer in the margins
	const SPOT_REACH = 260;
	let homeEl = $state<HTMLDivElement | null>(null);

	// one highlight shared by the course rows, offsetTop/offsetHeight place it regardless of transforms or scroll
	let cascadeEl = $state<HTMLDivElement | null>(null);
	let hiEl = $state<HTMLDivElement | null>(null);
	// n bumps when the highlight lands on a new row, replays the bar's opening
	let hi = $state({ top: 0, height: 0, on: false, snap: false, n: 0 });
	let hiRow: HTMLElement | null = null;
	let ptr: { x: number; y: number } | null = null;
	const rowOf = (t: EventTarget | null): HTMLElement | null => {
		const row = t instanceof Element ? t.closest<HTMLElement>('.trow') : null;
		return row && cascadeEl?.contains(row) ? row : null;
	};
	function placeHighlight(row: HTMLElement) {
		if (!app.incognito) return;
		const appear = !hi.on;
		if (row !== hiRow) hi.n++;
		hiRow = row;
		hi.top = row.offsetTop;
		hi.height = row.offsetHeight;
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
	// sliding highlight is incognito only, normal mode keeps each row's own hover
	$effect(() => {
		if (!app.incognito) untrack(hideHighlight);
	});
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
	$effect(() => {
		const root = homeEl;
		if (!root || (typeof matchMedia !== 'undefined' && !matchMedia('(hover: hover)').matches)) return;
		let raf = 0;
		let px = 0;
		let py = 0;
		let lit = new Set<HTMLElement>();
		const clear = (el: HTMLElement) => {
			el.classList.remove('spotlit');
			el.style.removeProperty('--spot-x');
			el.style.removeProperty('--spot-y');
			el.style.removeProperty('--card-rx');
			el.style.removeProperty('--card-ry');
		};
		function paint() {
			raf = 0;
			const next = new Set<HTMLElement>();
			for (const card of root!.querySelectorAll<HTMLElement>('.card')) {
				const r = card.getBoundingClientRect();
				// distance from the pointer to the card's box, 0 when inside it
				const dx = Math.max(r.left - px, 0, px - r.right);
				const dy = Math.max(r.top - py, 0, py - r.bottom);
				if (Math.hypot(dx, dy) > SPOT_REACH) continue;
				next.add(card);
				card.classList.add('spotlit');
				const x = ((px - r.left) / r.width) * 100;
				const y = ((py - r.top) / r.height) * 100;
				card.style.setProperty('--spot-x', `${x.toFixed(1)}%`);
				card.style.setProperty('--spot-y', `${y.toFixed(1)}%`);
				// tilt only the card actually under the pointer
				const inside = dx === 0 && dy === 0;
				card.style.setProperty('--card-rx', inside ? `${((y / 100 - 0.5) * -3).toFixed(2)}deg` : '0deg');
				card.style.setProperty('--card-ry', inside ? `${((x / 100 - 0.5) * 3).toFixed(2)}deg` : '0deg');
			}
			for (const el of lit) if (!next.has(el)) clear(el);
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
			for (const el of lit) clear(el);
			lit = new Set();
		}
		document.addEventListener('pointermove', onMove, { passive: true });
		document.documentElement.addEventListener('pointerleave', onLeave);
		return () => {
			document.removeEventListener('pointermove', onMove);
			document.documentElement.removeEventListener('pointerleave', onLeave);
			onLeave();
		};
	});
</script>

<svelte:head><title>Dashboard · Skylight</title></svelte:head>

<div class="home" bind:this={homeEl}>
	<header class="rise">
		<Avatar photo={profile?.photo ?? null} name={fname} size={56} />
		<div class="who">
			<h1>{hello}</h1>
			<p class="muted sub">
				{cols.label} · synced {timeAgo(app.lastChecked || snap.fetchedAt)}{#if nextSync} · next sync {nextSync}{/if} ·
				{#if app.canRefresh}
					<button class="link" onclick={refresh} disabled={app.syncing}>{#if app.syncing}<span class="spinner"></span> refreshing{:else}refresh{/if}</button>
				{:else}<a class="link" href="/app/guest">refresh</a>{/if}
			</p>
			{#if app.syncing}<div class="bar"><Progress value={0.6} label={status} /></div>{/if}
			{#if app.syncError}<p class="err small">{app.syncError}</p>{/if}
		</div>
	</header>

	{#if snap.incomplete}
		<p class="notice rise">Some grades are still loading. <button class="link" onclick={refresh} disabled={app.syncing}>Finish now</button></p>
	{/if}

	{#if awaiting && !snap.incomplete}
		<p class="notice rise">New semester data is loading. Grades show up here as your teachers enter them.</p>
	{/if}

	<section class="top stagger">
		<div class="card stats" class:incog={app.incognito}>
			<div class="statcol">
				<div class="avg">
					<!-- phone-only: room to show the current nine weeks beside the semester figure -->
					<div class="nwfig">
						<strong class="num" style:color={gradeColor(nwHeadline)}><CountUp value={nwHeadline} suffix="%" /></strong>
						<span class="avgtext"><span class="cap">{nwLabel}</span></span>
					</div>
					{#if filling}<i class="skeleton avgsk"></i>{:else}<strong class="num" style:color={gradeColor(headline)}><CountUp value={headline} suffix="%" /></strong>{/if}
					<span class="avgtext">
						<span class="cap">{headlineLabel}</span>
						{#if ranked != null && cumulative != null}<span class="second num">Cumulative {fmtPct(cumulative)}</span>{/if}
					</span>
				</div>
				<div class="mini">
					<div>{#if filling}<i class="skeleton minisk"></i>{:else}<b class="num" style:color={gradeColor(weekAvg)}><CountUp value={weekAvg} suffix="%" /></b>{/if}<span>This week</span></div>
					<div>{#if filling}<i class="skeleton minisk"></i>{:else}<b class="num"><CountUp value={week.length} decimals={0} /></b>{/if}<span>Graded</span></div>
					<div><b class="num"><CountUp value={daysLeft} decimals={0} fallback="–" /></b><span>Days left</span></div>
				</div>
				<div class="summary-ai"><AiOverview {digest} /></div>
				<!-- phone-only: replaces .mini and .trendfull, see heroDelta/heroSpark -->
				<div class="herospark mobile-only">
					<span class="num herodelta" style:color={heroDeltaColor}>{heroDelta == null ? '' : `${signed(heroDelta)} this period`}</span>
					{#if heroSpark}
						<svg width="64" height="22" viewBox="0 0 64 22" fill="none" aria-hidden="true">
							<polyline points={heroSpark} stroke={heroDeltaColor} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
						</svg>
					{/if}
				</div>
			</div>
			<div class="trendfull">
				<div class="row"><span class="cap">Trend</span>{#if trend.length}<b class="num" style:color={gradeColor(trend.at(-1)?.percent)}>{fmtPct(trend.at(-1)?.percent)}</b>{/if}</div>
				<div class="chart"><OverallChart points={trend} /></div>
			</div>
		</div>
	</section>

	<!-- phone-only: gpa/attendance/activity at a glance plus a plain class list, full breakdown is on the grades tab -->
	<section class="glance mobile-only stagger">
		<a href="/app/gpa" class="card glancecard">
			<span class="num big">{glanceGpa == null ? '–' : glanceGpa.toFixed(2)}</span>
			<span class="cap">GPA</span>
		</a>
		<a href="/app/attendance" class="card glancecard">
			<span class="num big" style:color={hasTotals && att!.totals.daysAbsent ? 'var(--warn)' : undefined}>{hasTotals ? att!.totals.daysAbsent ?? '–' : att?.days.length ?? '–'}</span>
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
			<div class="row"><h2>{cols.label} grades</h2><a class="faint small" href="/app/grades">Every period <Icon name="arrow" size={13} /></a></div>
			<div class="table" role="table" aria-label="Grades by class period">
				<div class="thead" role="row" class:no-exam={!hasExam}>
					<span></span><span>Class</span><span class="r">{cols.nw[0]}</span><span class="r">{cols.nw[1]}</span>{#if hasExam}<span class="r">Exam</span>{/if}<span class="r">Sem</span><span></span>
				</div>
				<div class="cascade" role="presentation" bind:this={cascadeEl} onpointerover={onHover} onpointermove={onHover} onpointerleave={onLeave} onfocusin={onFocusIn} onfocusout={onFocusOut}>
					{#if app.incognito}
						<div class="rowhi" class:on={hi.on} class:snap={hi.snap} bind:this={hiEl} style:transform="translateY({hi.top}px)" style:height="{hi.height}px" aria-hidden="true">{#key hi.n}<i class="bar"></i>{/key}</div>
					{/if}
					{#each rows as r (r.c.id)}
						<a class="trow" class:no-exam={!hasExam} class:incog={app.incognito} href="/app/courses/{r.c.id}" role="row" data-sheet-link onclick={(e) => openInGrades(e, r.c.id)}>
							<span class="per" title="Class period">{r.period ?? '·'}</span>
							<span class="name">
								{prettyCourse(r.c.name)}
								{#if app.hasWhatIf(r.c.id)}<em class="tag">what-if</em>{/if}
								{#if r.c.missingAssignments}<em class="tag miss">{r.c.missingAssignments} missing</em>{/if}
							</span>
							{#each r.nw as g, i (i)}<span class="r num sm nwcell" data-label={cols.nw[i]} style:grid-column={3 + i} style:color={gradeColor(g)}>{#if g == null && filling && r.c.grid[cols.nw[i]!]}<i class="skeleton cell"></i>{:else}{fmtPct(g)}{/if}</span>{/each}
							{#if hasExam}<span class="r num sm examcell" data-label="Exam" style:color={gradeColor(r.exam)}>{fmtPct(r.exam)}</span>{/if}
							<span class="r semcell num" data-label="Sem" style:color={gradeColor(r.sem)}>
								{#if r.sem == null && filling && cols.nw.some((p) => r.c.grid[p])}<i class="skeleton cell wide"></i>{:else}<b>{fmtPct(r.sem)}</b><i>{letter(r.sem)}</i>{/if}
							</span>
							<span class="go" aria-hidden="true"><Icon name="arrow" size={15} /></span>
						</a>
					{/each}
				</div>
			</div>
			<!-- phone-only: same rows as the table above with fewer columns -->
			<div class="mclasses mobile-only">
				{#each rows as r (r.c.id)}
					{@const first = r.nw.find((g) => g != null) ?? null}
					{@const last = r.nw.at(-1) ?? null}
					{@const trend = last != null && first != null && last !== first ? Math.round(last - first) : null}
					<a class="mrow" class:incog={app.incognito} href="/app/courses/{r.c.id}" data-sheet-link onclick={(e) => openInGrades(e, r.c.id)}>
						<span class="per" title="Class period">{r.period ?? '·'}</span>
						<span class="mname">
							<span class="mtitle">{prettyCourse(r.c.name)}</span>
						</span>
						<span class="mgrade">
							<strong class="num" style:color={gradeColor(r.sem)}>{letter(r.sem)}</strong>
							<span class="num faint">{fmtPct(r.sem)}</span>
						</span>
						<span class="mtrend num" style:color={trend == null ? 'var(--text-3)' : trend > 0 ? 'var(--good)' : trend < 0 ? 'var(--bad)' : 'var(--text-3)'}>
							{trend == null ? '' : trend > 0 ? `+${trend}` : trend}
						</span>
					</a>
				{/each}
			</div>
		</div>

		<aside class="side stagger">

			<div class="card compact" class:incog={app.incognito}>
				<div class="row"><h2>GPA</h2><a class="faint small" href="/app/gpa">Details</a></div>
				<div class="gpas">
					<div><b class="num"><CountUp value={(gpa.ranked.withCurrent ?? gpa.ranked.finished)} decimals={2} /></b><span>Ranked</span></div>
					<div><b class="num"><CountUp value={gpa.cumulative.withCurrent} decimals={2} /></b><span>Cumulative</span></div>
					<div><b class="num"><CountUp value={gpa.unweighted.withCurrent} decimals={2} /></b><span>Unweighted</span></div>
				</div>
			</div>

			<div class="card att-card compact">
				<div class="row"><h2>Attendance</h2><a class="faint small" href="/app/attendance">Details</a></div>
				{#if att}
					<div class="gpas">
						{#if hasTotals}
							<div><b class="num">{att.totals.daysAbsent ?? '–'}</b><span>Absent</span></div>
							<div><b class="num">{att.totals.daysUnexcused ?? '–'}</b><span>Unexcused</span></div>
							<div><b class="num">{att.totals.tardies ?? '–'}</b><span>Tardies</span></div>
						{:else}
							<div><b class="num">{att.days.length}</b><span>Days with entries</span></div>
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
					<ul class="preview" bind:this={newsUl}>
						{#each recentPreview as n, i (n.at + n.title + i)}
							<!-- svelte-ignore a11y_no_noninteractive_tabindex -- role/tabindex/keydown all toggle together with courseId -->
							<li
								class:clickable={!!n.courseId}
								class:incog={app.incognito}
								role={n.courseId ? 'link' : undefined}
								tabindex={n.courseId ? 0 : undefined}
								onclick={(ev) => onRowClick(ev, n)}
								onkeydown={(ev) => onRowKeydown(ev, n)}
							>
								<span class="dot" class:up={(n.delta ?? 0) > 0.004} class:down={(n.delta ?? 0) < -0.004}></span>
								<span class="t"><strong>{n.title}</strong><span class="line">{#each numParts(n) as g, gi (gi)}{#if g.n}<span class="blr">{g.t}</span>{:else}{g.t}{/if}{/each}</span></span>
								<span class="chipcell">{#if moved(n)}<em class="chip" class:up={(n.delta ?? 0) > 0.004} class:down={(n.delta ?? 0) < -0.004}>{signed(n.delta)}</em>{/if}</span>
								<span class="when faint">{timeAgo(n.at)}</span>
							</li>
						{/each}
					</ul>
					<a class="btn all" href="/app/activity"
						>{recent.length > recentPreview.length ? `${recent.length - recentPreview.length} more` : 'All activity'}
						<Icon name="arrow" size={15} /></a
					>
				{/if}
			</div>
		</aside>
	</section>

</div>

<style>
	/* 78px = shell + page padding from +layout.svelte .shell/main */
	.home { display: flex; flex-direction: column; gap: 10px; height: calc(100dvh - 78px); min-height: 0; overflow: hidden; }
	header { position: relative; display: flex; align-items: center; gap: 14px; }
	.who { flex: 1; min-width: 0; }
	h1 { font-size: 1.4rem; }
	.sub { margin: 3px 0 0; font-size: 0.85rem; display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
	/* out of flow so starting a refresh never pushes the cards down */
	.bar { position: absolute; top: 50%; right: 0; width: min(260px, 40%); transform: translateY(-50%); }
	.link { background: none; border: 0; padding: 0; cursor: pointer; color: inherit; font: inherit; text-decoration: underline; text-underline-offset: 2px; display: inline-flex; gap: 6px; align-items: center; }
	.small { font-size: 0.8rem; }
	.err { color: var(--bad); margin: 6px 0 0; }
	.notice { margin: 0; padding: 10px 14px; border-radius: 12px; background: var(--surface-2); border: 1px solid var(--border); font-size: 0.9rem; }

	/* home's cards only, scoped css keeps it off other pages */
	/* --spot-x/--spot-y/--card-rx/--card-ry default to centered/flat so a card never looks off before the pointer arrives */
	.card {
		position: relative;
		transform: perspective(900px) rotateX(var(--card-rx, 0deg)) rotateY(var(--card-ry, 0deg));
		transition: transform 0.25s cubic-bezier(0.2, 0.8, 0.3, 1);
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
		opacity: 0.6;
	}
	@media (prefers-reduced-motion: reduce) {
		.card {
			transform: none;
			transition: none;
		}
		.r,
		.mgrade,
		.mtrend,
		.avg strong,
		.second,
		.mini,
		.herodelta,
		.trendfull .row .num,
		.trendfull .chart,
		.gpas b {
			transition: none;
		}
	}

	.news li.clickable { margin: 0 -10px; padding-left: 10px; padding-right: 10px; border-radius: 10px; cursor: pointer; transition: background-color 0.2s ease; }
	.news li.clickable:hover, .news li.clickable:focus-visible { background: var(--surface-2); }
	.news li.clickable:focus-visible { outline: 2px solid var(--text-3); outline-offset: -2px; }

	/* incognito: numbers in an activity row get the same decoy, the up/down tint goes neutral so blur doesn't leak direction */
	.news li.incog .blr, .news li.incog .chip {
		position: relative;
		display: inline-block;
		transition: filter 0.2s ease, color 0.2s ease, background-color 0.2s ease;
	}
	.news li.incog .blr::after, .news li.incog .chip::after {
		content: '99.8';
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		color: var(--decoy);
		font-weight: 700;
		opacity: 0;
		pointer-events: none;
		transition: opacity 0.2s ease;
	}
	.news li.incog:not(:is(:hover, :focus, :focus-within, :active)) .blr, .news li.incog:not(:is(:hover, :focus, :focus-within, :active)) .chip {
		filter: blur(7px);
		color: transparent !important;
	}
	.news li.incog:not(:is(:hover, :focus, :focus-within, :active)) .chip { background: var(--surface-2); }
	.news li.incog:not(:is(:hover, :focus, :focus-within, :active)) .dot { background: var(--text-3); box-shadow: none; }
	.news li.incog:not(:is(:hover, :focus, :focus-within, :active)) .blr::after, .news li.incog:not(:is(:hover, :focus, :focus-within, :active)) .chip::after { opacity: 1; }
	.chip { font-style: normal; font-size: 0.78rem; font-weight: 650; padding: 2px 8px; border-radius: 999px; background: var(--surface-2); color: var(--text-2); font-variant-numeric: tabular-nums; }
	.chip.up { color: var(--good); background: color-mix(in srgb, var(--good) 15%, transparent); }
	.chip.down { color: var(--bad); background: color-mix(in srgb, var(--bad) 15%, transparent); }

	.top { display: grid; gap: 14px; }
	/* trend takes the full card height as its own column beside the stats */
	.stats { padding: 13px 20px; display: flex; align-items: stretch; gap: 22px; }
	.statcol { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: space-between; gap: 8px; }
	.avg { display: flex; align-items: center; gap: 12px; }
	.nwfig { display: none; }
	.avg strong { font-size: 2.1rem; font-weight: 700; letter-spacing: -0.03em; line-height: 1; transition: filter 0.2s ease; }
	.avgtext { display: flex; flex-direction: column; min-width: 0; }
	.cap { color: var(--text-2); font-size: 0.85rem; }
	.second { color: var(--text-3); font-size: 0.78rem; transition: filter 0.2s ease; }
	.mini { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; border-top: 1px solid var(--border); padding-top: 8px; transition: filter 0.2s ease; }
	.mini b, .gpas b { font-size: 1.15rem; font-weight: 650; display: block; transition: filter 0.2s ease; }
	.mini span, .gpas span { color: var(--text-3); font-size: 0.76rem; }
	.summary-ai :global(.ai) { margin-top: 0; padding-top: 6px; }
	.summary-ai :global(.out span) { -webkit-line-clamp: 1; line-clamp: 1; }
	.trendfull { flex: 1; min-width: 0; max-width: 420px; display: flex; flex-direction: column; border-left: 1px solid var(--border); padding-left: 22px; }
	.trendfull .row { margin-bottom: 4px; }
	.trendfull .row .num { transition: filter 0.2s ease; }
	.trendfull .chart { flex: 1; min-height: 0; transition: filter 0.2s ease; }

	.row { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
	/* only the list scrolls so the "all activity" link stays at the bottom */
	.news { padding: 12px 18px 12px; display: flex; flex-direction: column; overflow-y: hidden; }
	.news ul { list-style: none; margin: 0; padding: 0; }
	.news li { display: grid; grid-template-columns: 10px minmax(0, 1fr) auto auto; gap: 10px; align-items: center; padding: 3px 0; border-top: 1px solid var(--border); }
	.news li:first-child { border-top: 0; }
	.dot { width: 8px; height: 8px; border-radius: 50%; background: var(--text-3); }
	.dot.up { background: var(--good); box-shadow: 0 0 0 4px color-mix(in srgb, var(--good) 18%, transparent); }
	.dot.down { background: var(--bad); box-shadow: 0 0 0 4px color-mix(in srgb, var(--bad) 18%, transparent); }
	.t { display: flex; flex-direction: column; min-width: 0; }
	.t strong { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.line { color: var(--text-2); font-size: 0.88rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.when { font-size: 0.76rem; white-space: nowrap; }
	.unread { font-size: 0.78rem; padding: 3px 10px; border-radius: 999px; background: var(--accent); color: var(--accent-text); animation: pop 0.4s ease both; }
	.empty { margin: 12px 0 18px; }

	.preview { list-style: none; margin: 6px 0 0; padding: 0; flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; }
	/* .news is what scrolls, so stick to the bottom of its scrollport, hints at more below */
	.preview::after {
		content: '';
		position: sticky;
		bottom: 0;
		display: block;
		height: 24px;
		margin-top: -24px;
		background: linear-gradient(to bottom, transparent, var(--surface));
		pointer-events: none;
	}
	.all { margin-top: 8px; width: 100%; justify-content: center; padding: 6px 12px; font-size: 0.83rem; background: var(--surface-2); }
	.all:hover { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }

	/* default stretch (no align-items: start) is what matches grades and side card heights */
	.cols { display: grid; grid-template-columns: minmax(0, 1fr) 330px; gap: 14px; flex: 1; min-height: 0; }
	.grades { display: flex; flex-direction: column; min-height: 0; padding-top: 16px; padding-bottom: 18px; }
	.table { min-width: 600px; margin-top: 4px; flex: 1; min-height: 0; display: flex; flex-direction: column; overflow-x: auto; }
	.table .thead { flex: none; }
	/* rows flex-grow into spare room when there are few courses, shrink back when there's none */
	.table .cascade { position: relative; flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; }
	.thead, .trow { display: grid; grid-template-columns: 34px minmax(0, 1fr) 76px 76px 76px 92px 22px; gap: 8px; align-items: center; }
	/* exam column dropped: one fewer 76px track, semcell/go shift down a column */
	.thead.no-exam, .trow.no-exam { grid-template-columns: 34px minmax(0, 1fr) 76px 76px 92px 22px; }
	.trow.no-exam .semcell { grid-column: 5; }
	.trow.no-exam .go { grid-column: 6; }
	.thead { font-size: 0.75rem; color: var(--text-3); padding: 0 8px 8px; }
	.trow { position: relative; z-index: 1; flex: 1 1 auto; padding: 8px 8px; border-radius: 10px; transition: background-color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease; }
	.trow::before { content: ''; position: absolute; left: 1px; top: 6px; bottom: 6px; width: 3px; border-radius: 3px; background: var(--accent); opacity: 0; transform: scaleY(0.35); transform-origin: center; transition: opacity 0.2s ease, transform 0.25s cubic-bezier(0.3, 1.4, 0.5, 1); }
	.trow:not(.incog):hover { background: var(--surface-2); transform: translateX(4px); box-shadow: 0 8px 20px rgb(0 0 0 / 0.14); }
	.trow:not(.incog):hover::before { opacity: 1; transform: scaleY(1); }
	/* shared hover highlight, same as the grades tab's, fill/shadow/accent bar glide together */
	.rowhi { position: absolute; left: 0; right: 0; top: 0; z-index: 0; border-radius: 10px; background: var(--surface-2); box-shadow: 0 8px 20px rgb(0 0 0 / 0.14); opacity: 0; pointer-events: none; animation: none; transition: transform 0.25s cubic-bezier(0.25, 0.8, 0.3, 1), height 0.25s cubic-bezier(0.25, 0.8, 0.3, 1), opacity 0.18s ease; }
	.rowhi.on { opacity: 1; }
	.rowhi.snap { transition: opacity 0.18s ease; }
	.rowhi .bar { position: absolute; left: 1px; top: 6px; bottom: 6px; width: 3px; border-radius: 3px; background: var(--accent); animation: baropen 0.25s cubic-bezier(0.3, 1.4, 0.5, 1) both; }
	@keyframes baropen { from { opacity: 0; transform: scaleY(0.35); } to { opacity: 1; transform: scaleY(1); } }
	.trow:focus-visible { outline: 2px solid var(--text-3); outline-offset: -2px; }
	@media (prefers-reduced-motion: reduce) { .rowhi { transition: opacity 0.12s ease; } }
	.per { grid-column: 1; display: grid; place-items: center; width: 30px; height: 30px; border-radius: 9px; background: var(--surface-2); color: var(--text-2); font-size: 0.82rem; font-weight: 650; font-variant-numeric: tabular-nums; }
	.name { grid-column: 2; min-width: 0; font-size: 1rem; font-weight: 500; }
	.examcell { grid-column: 5; }
	.go { grid-column: 7; display: grid; place-items: center; color: var(--text-3); transition: color 0.2s ease, transform 0.2s ease; }
	.trow:hover .go { color: var(--text); transform: translateX(2px); }
	/* incognito: a row's grade cells (.r) blur as one unit, :active too so press-and-hold reveals on a phone */
	/* incognito: real content stays in the box (widths don't jump) but goes invisible, a fixed "99" is drawn instead */
	/* color is !important only to beat the inline grade colour, and only while hidden so reveal can transition */
	.home { --decoy: hsl(129 var(--grade-s, 60%) var(--grade-l, 42%)); } /* what gradeColor(99.8) gives */
	.trow.incog .r,
	.mrow.incog .mgrade,
	.mrow.incog .mtrend,
	.stats.incog .avg strong,
	.stats.incog .second,
	.stats.incog .mini > div:first-child b,
	.stats.incog .herospark .herodelta,
	.stats.incog .trendfull .row .num {
		position: relative;
		transition: filter 0.2s ease, color 0.2s ease;
	}
	.trow.incog .r::after,
	.mrow.incog .mgrade::after,
	.mrow.incog .mtrend::after,
	.stats.incog .avg strong::after,
	.stats.incog .second::after,
	.stats.incog .mini > div:first-child b::after,
	.stats.incog .herospark .herodelta::after,
	.stats.incog .trendfull .row .num::after {
		content: '99.8';
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: flex-end;
		color: var(--decoy);
		font-weight: 700;
		opacity: 0;
		pointer-events: none;
		transition: opacity 0.2s ease;
	}
	.stats.incog .avg strong::after,
	.stats.incog .second::after,
	.stats.incog .mini > div:first-child b::after,
	.stats.incog .herospark .herodelta::after,
	.stats.incog .trendfull .row .num::after {
		justify-content: flex-start;
	}
	.trow.incog .r > *,
	.mrow.incog .mgrade > * {
		transition: opacity 0.2s ease;
	}
	.trow.incog:not(:is(:hover, :focus, :focus-within, :active)) .r,
	.mrow.incog:not(:is(:hover, :focus, :focus-within, :active)) .mgrade,
	.mrow.incog:not(:is(:hover, :focus, :focus-within, :active)) .mtrend {
		filter: blur(7px);
		color: transparent !important;
	}
	.stats.incog:not(:is(:hover, :focus-within)) .avg strong,
	.stats.incog:not(:is(:hover, :focus-within)) .second,
	.stats.incog:not(:is(:hover, :focus-within)) .mini > div:first-child b,
	.stats.incog:not(:is(:hover, :focus-within)) .herospark .herodelta,
	.stats.incog:not(:is(:hover, :focus-within)) .trendfull .row .num {
		filter: blur(7px);
		color: transparent !important;
	}
	.trow.incog:not(:is(:hover, :focus, :focus-within, :active)) .r::after,
	.mrow.incog:not(:is(:hover, :focus, :focus-within, :active)) .mgrade::after,
	.mrow.incog:not(:is(:hover, :focus, :focus-within, :active)) .mtrend::after,
	.stats.incog:not(:is(:hover, :focus-within)) .avg strong::after,
	.stats.incog:not(:is(:hover, :focus-within)) .second::after,
	.stats.incog:not(:is(:hover, :focus-within)) .mini > div:first-child b::after,
	.stats.incog:not(:is(:hover, :focus-within)) .herospark .herodelta::after,
	.stats.incog:not(:is(:hover, :focus-within)) .trendfull .row .num::after {
		opacity: 1;
	}
	.trow.incog:not(:is(:hover, :focus, :focus-within, :active)) .r > *,
	.mrow.incog:not(:is(:hover, :focus, :focus-within, :active)) .mgrade > * {
		opacity: 0;
	}
	/* the gpa figures are the real numbers, plainly blurred, no decoy */
	.compact.incog:not(:is(:hover, :focus-within)) .gpas b { filter: blur(14px); }
	/* decoy is a made-up chart, a green line hugging the 100 level (geometry matches OverallChart's 10px top pad of 120) */
	.stats.incog .trendfull .chart { position: relative; }
	.stats.incog .trendfull .chart::after {
		content: '';
		position: absolute;
		inset: 0;
		background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 120' preserveAspectRatio='none'%3E%3Cg stroke='rgba(128,128,128,0.6)' stroke-width='1' vector-effect='non-scaling-stroke'%3E%3Cline x1='30' y1='10' x2='400' y2='10'/%3E%3Cline x1='30' y1='40' x2='400' y2='40'/%3E%3Cline x1='30' y1='70' x2='400' y2='70'/%3E%3Cline x1='30' y1='100' x2='400' y2='100'/%3E%3C/g%3E%3Cg fill='rgba(128,128,128,0.8)'%3E%3Crect x='4' y='6' width='18' height='7' rx='2'/%3E%3Crect x='4' y='36' width='18' height='7' rx='2'/%3E%3Crect x='4' y='66' width='18' height='7' rx='2'/%3E%3Crect x='4' y='96' width='18' height='7' rx='2'/%3E%3Crect x='34' y='110' width='34' height='7' rx='2'/%3E%3Crect x='360' y='110' width='34' height='7' rx='2'/%3E%3C/g%3E%3Cpolyline fill='none' stroke='hsl(127,60%,42%)' stroke-width='3.5' stroke-linejoin='round' stroke-linecap='round' vector-effect='non-scaling-stroke' points='30,24 70,17 110,20 150,13 190,16 230,12 270,14 310,11 350,13 395,10'/%3E%3C/svg%3E") center / 100% 100% no-repeat;
		opacity: 0;
		pointer-events: none;
		transition: opacity 0.2s ease;
	}
	.stats.incog .trendfull .chart > :global(*) { transition: opacity 0.2s ease; }
	.stats.incog:not(:is(:hover, :focus-within)) .trendfull .chart { filter: blur(7px); }
	.stats.incog:not(:is(:hover, :focus-within)) .trendfull .chart::after { opacity: 1; }
	.stats.incog:not(:is(:hover, :focus-within)) .trendfull .chart > :global(*) { opacity: 0; }
	.r { text-align: right; transition: filter 0.2s ease; }
	.sm { font-size: 0.92rem; }
	/* center, not baseline: the letter is much smaller than the percent and floated above its center */
	.semcell { grid-column: 6; display: flex; align-items: center; justify-content: flex-end; gap: 8px; }
	.semcell b { font-size: 1.2rem; }
	.semcell i { font-style: normal; font-weight: 700; font-size: 0.84rem; width: 1ch; }
	.avgsk { display: block; width: 140px; height: 34px; border-radius: 10px; }
	.minisk { display: block; width: 54px; height: 20px; margin-bottom: 4px; }
	.skeleton.cell { display: inline-block; width: 48px; height: 13px; vertical-align: middle; }
	.skeleton.cell.wide { width: 70px; }
	.tag { font-style: normal; font-size: 0.7rem; margin-left: 8px; padding: 2px 7px; border-radius: 999px; background: var(--surface-2); color: var(--text-2); border: 1px solid var(--border); }
	.tag.miss { color: var(--bad); }

	/* recent activity stretches to fill the column, matching the grades table's height */
	.side { display: flex; flex-direction: column; gap: 10px; min-height: 0; }
	/* overflow-x:hidden is deliberate: a non-visible overflow-y makes overflow-x compute to auto, so a sub-pixel overflow drew a scrollbar */
	.side > .card { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; }
	.note p { margin: 8px 0 12px; }
	.ok { color: var(--good); display: flex; gap: 8px; align-items: center; font-weight: 500; }
	.gpas { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 10px; }
	.side > .compact { flex: none; }
	.side > .compact { padding: 10px 14px; }
	.compact h2 { font-size: 0.9rem; line-height: 1.2; }
	.compact .gpas { gap: 6px; margin-top: 6px; }
	.compact .gpas b { font-size: 0.98rem; line-height: 1.2; }
	.compact .gpas span { font-size: 0.72rem; line-height: 1.2; }
	.compact .small { margin: 6px 0 0; line-height: 1.35; }
	.chart { position: relative; }
	.chart :global(svg) { position: absolute; inset: 0; }

	@media (max-width: 1100px) {
		.cols { grid-template-columns: 1fr; }
		.home { height: auto; min-height: 0; overflow: visible; }
		.table { overflow-x: visible; }
		.table .cascade { overflow-y: visible; }
		/* no fixed height to share out, so don't force an inner scrollbar on a list already capped to 6 */
		.side > .card { overflow-y: visible; }
		.preview { overflow-y: visible; }
		.preview::after { content: none; }
	}
	@media (max-height: 760px) and (min-width: 1101px) {
		.home { height: auto; overflow: visible; }
		.table .cascade { overflow-y: visible; }
		.side > .card { overflow-y: visible; }
		.preview { overflow-y: visible; }
		.preview::after { content: none; }
	}
	.mobile-only { display: none; }

	.glance { display: none; grid-template-columns: repeat(3, 1fr); gap: 10px; }
	.glancecard { position: relative; padding: 16px 10px; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 7px; }
	.glancecard .big { font-size: 1.4rem; font-weight: 700; }
	.glancecard .cap { color: var(--text-3); font-size: 0.68rem; letter-spacing: 0.01em; }
	.dotflag { position: absolute; top: 13px; right: 13px; width: 6px; height: 6px; border-radius: 999px; background: var(--bad); }

	/* no display here: .mclasses has .mobile-only, redeclaring it would win by source order and defeat the toggle */
	.mclasses { flex-direction: column; }
	.mrow { display: flex; align-items: center; gap: 12px; padding: 15px 2px; border-top: 1px solid var(--border); }
	.mclasses .mrow:first-child { border-top: 0; }
	.mname { flex: 1 1 auto; min-width: 0; }
	.mtitle { display: block; font-size: 0.9375rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.mgrade { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; transition: filter 0.2s ease; }
	.mgrade strong { font-size: 0.9375rem; font-weight: 700; }
	.mgrade span { font-size: 0.66rem; }
	.mtrend { width: 30px; text-align: right; font-size: 0.75rem; font-weight: 700; transition: filter 0.2s ease; }

	.herospark { align-items: center; gap: 10px; border-top: 1px solid var(--border); padding-top: 12px; }
	.herodelta { font-size: 0.78rem; font-weight: 700; transition: filter 0.2s ease; }
	.herospark svg { margin-left: auto; flex: none; }

	@media (max-width: 700px) {
		.att-card { display: none; }
		.side > .compact { display: none; }
		/* no room on a phone for a one-line summary on top of the hero */
		.summary-ai { display: none; }
		.nwfig { display: flex; align-items: center; gap: 7px; padding-right: 14px; margin-right: 2px; border-right: 1px solid var(--border); }
		.stats { flex-direction: column; gap: 14px; }
		/* no room on a phone, .herospark replaces both */
		.mini { display: none; }
		.trendfull { display: none; }
		.mobile-only { display: flex; }
		.glance { display: grid; }
		/* dense table gives way to .mclasses, like the grades tab dropping its switcher here */
		.table { display: none; }
		header { flex-wrap: wrap; }
		/* no empty side on a phone, so it hugs the header's bottom edge, label dropped */
		.bar { top: auto; bottom: -8px; left: 0; right: 0; width: auto; transform: none; }
		.bar :global(.label) { display: none; }
		.avg strong { font-size: 1.9rem; }
		.news li { grid-template-columns: 10px minmax(0, 1fr) auto; }
		.news .when { display: none; }
	}
</style>
