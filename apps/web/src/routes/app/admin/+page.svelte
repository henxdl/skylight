<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { showToast } from '$lib/toast.svelte';
	import { onMount, tick } from 'svelte';
	import { codeMeaning, DEFAULT_DISTRICT, msBuckets, RETENTION_WEEKS, summarizeInsights, summarizeTour, WEEKDAYS, type AnalyticsReport } from '@skylight/core';
	import { analyticsCache } from '$lib/adminCache';
	import Icon from '$lib/components/Icon.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { scrollCues } from '$lib/scrollCues.svelte';
	import { apiCall, ApiError, errText } from '$lib/state.svelte';
	import { isTheme, themeInfo } from '$lib/themes';

	let scroller = $state<HTMLDivElement | null>(null);
	const cues = scrollCues(() => scroller);

	// access is gated server-side via ADMIN_USERNAMES, not in this component
	const RANGES = [7, 30, 90] as const;
	let days = $state<(typeof RANGES)[number]>(30);
	let report = $state<AnalyticsReport | null>(null);
	let loading = $state(true);
	let denied = $state(false);

	// every range is fetched when the tab opens, so switching 7/30/90 never waits
	async function fetchRange(d: (typeof RANGES)[number]) {
		try {
			const r = await apiCall<AnalyticsReport>('GET', `/app/api/admin/analytics?days=${d}`);
			analyticsCache.set(d, r);
			if (d === days) {
				report = r;
			}
		} catch (e) {
			if (e instanceof ApiError && (e.status === 404 || e.status === 401)) denied = true;
			else if (d === days && !analyticsCache.has(d)) showToast(errText(e, 'Could not load usage.'), 'error');
		} finally {
			if (d === days) loading = false;
		}
	}
	onMount(() => {
		// the one on screen goes first
		for (const d of [days, ...RANGES.filter((r) => r !== days)]) void fetchRange(d);
	});
	// a cached range shows at once, one still in flight shows the loading state until its fetch lands
	$effect(() => {
		const cached = analyticsCache.get(days);
		report = cached ?? null;
		loading = !cached;
	});

	type Day = {
		day: string;
		students: number;
		visitors: number;
		pageviews: number;
		signups: number;
		signins: number;
		opens: number;
		syncAccount: number;
		syncBackground: number;
	};

	const table = $derived.by<Day[]>(() => {
		if (!report) return [];
		const r = report;
		const out = new Map<string, Day>();
		for (let t = Date.parse(`${r.from}T12:00:00Z`); ; t += 86_400_000) {
			const d = new Date(t).toISOString().slice(0, 10);
			out.set(d, {
				day: d,
				students: 0,
				visitors: 0,
				pageviews: 0,
				signups: 0,
				signins: 0,
				opens: 0,
				syncAccount: 0,
				syncBackground: 0
			});
			if (d >= r.to) break;
		}
		for (const row of r.rows) {
			const d = out.get(row.day);
			if (!d) continue;
			if (row.event === 'pageview') d.pageviews += row.n;
			else if (row.event === 'signup') d.signups += row.n;
			else if (row.event === 'signin') d.signins += row.n;
			else if (row.event === 'open') d.opens += row.n;
			else if (row.event === 'sync' && row.detail === 'account') d.syncAccount += row.n;
			else if (row.event === 'sync' && row.detail === 'background') d.syncBackground += row.n;
			else if (row.event === 'unique' && row.detail === 'student:day') d.students = row.n;
			else if (row.event === 'unique' && row.detail === 'visitor:day') d.visitors = row.n;
		}
		// today is still in progress, so its uniques come from the live counter, not the rolled-up rows
		const today = out.get(r.live.day);
		if (today) {
			today.students = r.live.today.student;
			today.visitors = r.live.today.visitor;
		}
		return [...out.values()];
	});

	const months = $derived.by(() => {
		if (!report) return [];
		const m = new Map<string, { month: string; students: number; visitors: number }>();
		const at = (month: string) =>
			m.get(month) ?? m.set(month, { month, students: 0, visitors: 0 }).get(month)!;
		for (const row of report.rows) {
			if (row.event !== 'unique') continue;
			if (row.detail === 'student:month') at(row.day.slice(0, 7)).students = row.n;
			if (row.detail === 'visitor:month') at(row.day.slice(0, 7)).visitors = row.n;
		}
		const now = at(report.live.month);
		now.students = report.live.thisMonth.student;
		now.visitors = report.live.thisMonth.visitor;
		return [...m.values()].sort((a, b) => b.month.localeCompare(a.month));
	});

	function totals(event: string) {
		if (!report) return [];
		const sum = new Map<string, number>();
		for (const row of report.rows)
			if (row.event === event && row.day >= report.from)
				sum.set(row.detail, (sum.get(row.detail) ?? 0) + row.n);
		return [...sum].map(([detail, n]) => ({ detail, n })).sort((a, b) => b.n - a.n);
	}
	const pages = $derived(totals('pageview'));
	const features = $derived(totals('feature'));
	const codes = $derived(totals('attendance-code').filter((c) => codeMeaning(c.detail, null, DEFAULT_DISTRICT) == null));
	const legend = $derived(totals('attendance-legend').map((r) => ({ ...r, code: r.detail.split('=')[0] ?? '', lab: r.detail.slice(r.detail.indexOf('=') + 1) })));
	const fails = $derived([...totals('skyward-error'), ...totals('api-5xx')].sort((a, b) => b.n - a.n));
	const tour = $derived(report ? summarizeTour(report.rows, report.from) : null);
	// tour steps are counted by index, so the names live here in the same order as TutorialOverlay
	const TOUR_STEPS = ['Welcome', 'Skylight', 'Navigation', 'At a glance', 'Classes', 'GPA', 'Alerts', "What's new", 'Settings', 'Done'];
	const pctOf = (n: number, d: number) => (d > 0 ? `${Math.round((n / d) * 100)}%` : '–');
	const secs = (v: number | null) => {
		if (v == null) return '–';
		const s = Math.round(v / 1000);
		return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
	};
	const sum = (k: keyof Omit<Day, 'day'>) => table.reduce((a, d) => a + d[k], 0);
	const recent = $derived([...table].reverse());

	const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
	const fig = (n: number) => (n >= 10_000 ? compact.format(n) : n.toLocaleString('en'));
	const dayLabel = (d: string) =>
		new Date(`${d}T12:00:00Z`).toLocaleDateString('en', {
			month: 'short',
			day: 'numeric',
			timeZone: 'UTC'
		});
	const monthLabel = (m: string) =>
		new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en', {
			month: 'long',
			year: 'numeric',
			timeZone: 'UTC'
		});

	const PAGE_NAMES: Record<string, string> = {
		'/(site)': 'Home',
		'/(site)/features': 'Features',
		'/(site)/how-it-works': 'How it works',
		'/(site)/security': 'Security',
		'/(site)/privacy': 'Privacy',
		'/(site)/terms': 'Terms',
		'/(site)/faq': 'FAQ',
		'/(site)/about': 'About',
		'/app': 'Dashboard',
		'/app/courses/[id]': 'A class',
		'/app/grades': 'Grades',
		'/app/activity': 'Activity',
		'/app/gpa': 'GPA',
		'/app/attendance': 'Attendance',
		'/app/schedule': 'Schedule',
		'/app/settings': 'Settings',
		'/app/login': 'Sign in',
		'/app/signup': 'Sign up',
		'/app/guest': 'Guest sign-in',
		'/app/reset': 'Password reset',
		'/app/admin': 'This page',
		'/app/admin/feedback': 'Admin feedback',
		'/app/admin/releases': 'Admin releases'
	};
	const FEATURE_NAMES: Record<string, string> = {
		whatif: 'What-if edits',
		solver: '"What do I need?"',
		theme: 'Theme switched',
		'ai-overview': 'AI overview',
		push: 'Phone alerts turned on',
		// shared prefix so the easter egg reads as one group in the table
		'dopamine-on': 'Dopamine mode on',
		'dopamine-off': 'Dopamine mode off',
		'dopamine-minecraft': 'Dopamine: Minecraft parkour',
		'dopamine-subway': 'Dopamine: Subway Surfers',
		'dopamine-sand': 'Dopamine: sand cutting',
		'dopamine-gta': 'Dopamine: GTA 5 ramp',
		'exam-wi': 'Exam what-if',
		'exam-need': '"What do I need on the exam?"',
		'wi-reset-all': 'Reset all what-ifs'
	};

	const ins = $derived(report ? summarizeInsights(report) : null);
	const DWELL = msBuckets('dwell');
	// under a second is never written, so the first bucket is always empty
	const SLOW = msBuckets('api').slice(1);
	const SYNC = msBuckets('sync');
	const MODE_NAMES: Record<string, string> = { t1: 'Tier 1', t2: 'Tier 2', sample: 'Sample data', out: 'Signed out' };
	const POPUP_NAMES: Record<string, string> = {
		whatsnew: "What's new",
		notify: 'Notification prompt',
		install: 'Install prompt',
		dopamine: 'Dopamine picker',
		feedback: 'Feedback'
	};
	const total = (rec: Record<string, number>) => Object.values(rec).reduce((a, n) => a + n, 0);
	const share = (rec: Record<string, number>, k: string) => pctOf(rec[k] ?? 0, total(rec));
	const ratio = (v: number | null) => (v == null ? '–' : `${Math.round(v * 100)}%`);
	const courseFrom = (k: string) => (k === 'plain' ? 'From a list' : `From an alert, ${k.slice(6)}`);
	const funnelTop = $derived(Math.max(1, ...(ins?.funnel.map((f) => f.n) ?? [])));
	const hourTop = $derived(Math.max(1, ...(ins?.sync.hours ?? [])));
	const heatTop = $derived(Math.max(1, ...(ins?.gradesAt.flat() ?? [])));
	const busiest = $derived.by(() => {
		let best: { d: number; h: number; n: number } | null = null;
		for (const [d, row] of (ins?.gradesAt ?? []).entries())
			for (const [h, n] of row.entries()) if (n > (best?.n ?? 0)) best = { d, h, n };
		return best;
	});
	const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;

	// ranges zero-fill every day, so trim the dead leading stretch on young sites and the bars widen to the real data
	const chartDays = $derived.by(() => {
		const firstReal = table.findIndex((d) => d.students > 0 || d.visitors > 0 || d.signups > 0);
		return firstReal <= 0 ? table : table.slice(firstReal);
	});
	// same bars, unique students or new accounts
	let metric = $state<'students' | 'signups'>('students');
	const METRICS = { students: 'Students', signups: 'Sign-ups' } as const;
	const UNITS = { students: 'students', signups: 'sign-ups' } as const;
	const peak = $derived(Math.max(1, ...chartDays.map((d) => d[metric])));
	let hover = $state<number | null>(null);
	const shown = $derived(hover == null ? null : chartDays[hover]);
	// the tip stays mounted and slides between bars, so it keeps the last day while it fades out
	let lastHover = $state(0);
	$effect(() => {
		if (hover != null) lastHover = hover;
	});
	const tipDay = $derived(chartDays[Math.min(lastHover, chartDays.length - 1)]);
	// one tab stop for the whole chart, arrows walk the days
	let cur = $state<number | null>(null);
	const tabAt = $derived(Math.min(cur ?? chartDays.length - 1, chartDays.length - 1));
	function onBarKey(e: KeyboardEvent, i: number) {
		const n = chartDays.length;
		const to =
			e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null;
		if (to == null) return;
		e.preventDefault();
		const j = Math.max(0, Math.min(n - 1, to));
		cur = j;
		((e.currentTarget as HTMLElement).parentElement?.children[j] as HTMLElement | undefined)?.focus();
	}

	// cards preview a few rows, "View all" opens the table in a popup so the page stays one screen
	type Full = 'days' | 'months' | 'pages' | 'features' | 'themes';
	const FULL_TITLES: Record<Full, string> = {
		days: 'Day by day',
		months: 'By month',
		pages: 'Pages',
		features: 'Features',
		themes: 'Themes now'
	};
	const themes = $derived(report?.themes ?? []);
	const themeTotal = $derived(themes.reduce((a, t) => a + t.n, 0));
	// '' is an account that never changed it, so it's still on the default
	const themeName = (id: string) =>
		id === '' ? `${themeInfo('dark').label} (never changed)` : isTheme(id) ? themeInfo(id).label : id;
	const PREVIEW = 5;
	let full = $state<Full | null>(null);
	let panel = $state<HTMLDivElement | null>(null);
	let opener: HTMLElement | null = null;

	function openFull(which: Full, e: MouseEvent) {
		opener = e.currentTarget as HTMLElement;
		full = which;
		void tick().then(() => panel?.focus());
	}
	function closeFull() {
		full = null;
		opener?.focus();
		opener = null;
	}
</script>

{#snippet bars(list: Array<{ bucket: string; n: number }>)}
	{@const top = Math.max(1, ...list.map((b) => b.n))}
	<div class="blist">
		{#each list as b (b.bucket)}
			<div class="frow"><span class="num">{b.bucket}</span><span class="fbar"><i style:width="{(b.n / top) * 100}%"></i></span><span class="r num">{fig(b.n)}</span></div>
		{/each}
	</div>
{/snippet}

{#snippet themeTable(rows: typeof themes)}
	<table>
		<thead><tr><th>Theme</th><th class="r">Accounts</th><th class="r">Share</th></tr></thead>
		<tbody>
			{#each rows as t (t.theme)}
				<tr><td>{themeName(t.theme)}</td><td class="r">{t.n}</td><td class="r">{pctOf(t.n, themeTotal)}</td></tr>
			{/each}
		</tbody>
	</table>
{/snippet}

<svelte:head>
	<title>Usage · Skylight</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if denied}
	<p class="muted">Not found.</p>
{:else}
	<div class="page">
		<header class="head">
			<div class="htitle">
				<!-- phone-only: admin is reached from settings, not a tab, so it needs its own way back -->
				<a href="/app/settings" class="back mobile-only" aria-label="Back to settings"
					><Icon name="back" size={18} /></a
				>
				<div>
					<h1>
						Usage
						<span class="tipwrap">
							<button class="info" type="button" aria-label="How these numbers are counted" aria-describedby="usage-howto"
								><Icon name="info" size={16} /></button
							>
							<span class="howto popup-surface" id="usage-howto" role="tooltip">
								Students count once a day and once a month. Visitors are signed-out browsers, so a shared network can undercount. Browsers sending Do Not Track aren't counted.
							</span>
						</span>
					</h1>
					<p class="muted sub">Anonymous counts. Nothing here can be traced to a student.</p>
				</div>
			</div>
			<div class="seg" role="radiogroup" aria-label="Range">
				{#each RANGES as r (r)}
					<button
						class="btn"
						class:primary={days === r}
						role="radio"
						aria-checked={days === r}
						onclick={() => (days = r)}>{r} days</button
					>
				{/each}
			</div>
		</header>
		<div class="bodywrap">
			<i class="fade top pgfade" class:on={cues.past} aria-hidden="true"></i>
			<div class="scroller edges" class:fdt={cues.past} class:fdb={cues.more} bind:this={scroller}>

		{#if report}
			<div class="body" class:stale={loading}>
				<section class="kpis">
					<div class="card hero">
						<span class="label">Monthly active students</span>
						<strong class="value">{fig(report.live.activeStudents)}</strong>
						<span class="faint note">Last 30 days</span>
					</div>
					<div class="card tile">
						<span class="label">Weekly active students</span>
						<strong class="value">{fig(report.live.weekStudents)}</strong>
						<span class="faint note">Last 7 days</span>
					</div>
					<div class="card tile">
						<span class="label">Students, all time</span>
						<strong class="value">{fig(report.live.allTime.student)}</strong>
					</div>
					<div class="card tile">
						<span class="label">Students today</span>
						<strong class="value">{fig(report.live.today.student)}</strong>
					</div>
					<div class="card tile">
						<span class="label">Visitors today</span>
						<strong class="value">{fig(report.live.today.visitor)}</strong>
					</div>
					<div class="card tile">
						<span class="label">Visitors this month</span>
						<strong class="value">{fig(report.live.thisMonth.visitor)}</strong>
					</div>
					<div class="card tile">
						<span class="label">Sign-ups, {days} days</span>
						<strong class="value">{fig(sum('signups'))}</strong>
					</div>
					<div class="card tile">
						<span class="label">Dopamine mode users</span>
						<strong class="value">{fig(report.live.thisMonth.dopamine)}</strong>
						<span class="faint note">this month, {fig(report.live.allTime.dopamine)} ever</span>
					</div>
					<div class="card tile">
						<span class="label">Opened on mobile this month</span>
						<strong class="value">{fig(report.live.thisMonth.mobile)}</strong>
						{#if report.live.thisMonth.student > 0}
							<span class="faint note"
								>{pctOf(report.live.thisMonth.mobile, report.live.thisMonth.student)} of students</span
							>
						{/if}
					</div>
					{#if report.background}
						<div class="card tile">
							<span class="label">Push accounts</span>
							<strong class="value">{fig(report.background.users)}</strong>
							<span class="faint note">{fig(report.background.withPush)} with phone alerts on</span>
						</div>
					{/if}
				</section>

				<section class="card">
					<div class="row">
						<h2>{METRICS[metric]} per day</h2>
						<div class="cmeta">
							<span class="faint small">{dayLabel(report.from)} to {dayLabel(report.to)}</span>
							<div class="seg mini" role="radiogroup" aria-label="Chart">
								{#each Object.entries(METRICS) as [k, lab] (k)}
									<button
										class="btn"
										class:primary={metric === k}
										role="radio"
										aria-checked={metric === k}
										onclick={() => (metric = k as typeof metric)}>{lab}</button
									>
								{/each}
							</div>
						</div>
					</div>
					<div
						class="chart"
						role="group"
						aria-label={metric === 'students'
							? 'Unique students per day, use the arrow keys to move between days. The same numbers are in the day by day table.'
							: 'New accounts per day, use the arrow keys to move between days.'}
					>
						<div class="peakline" aria-hidden="true"><span class="num">{fig(peak)}</span></div>
						{#key `${days}:${metric}`}
						<div class="cols" style:--n={chartDays.length}>
							{#each chartDays as d, i (d.day)}
								<button
									class="slot"
									class:today={d.day === report.live.day}
									aria-label="{dayLabel(d.day)}: {d[metric]} {UNITS[metric]}"
									tabindex={i === tabAt ? 0 : -1}
									onkeydown={(e) => onBarKey(e, i)}
									onpointerenter={() => (hover = i)}
									onpointerleave={() => (hover = null)}
									onfocus={() => (hover = i)}
									onblur={() => (hover = null)}
								>
									<i style:height="{(d[metric] / peak) * 100}%" style:--i={i}></i>
								</button>
							{/each}
						</div>
					{/key}
						{#if tipDay}
							<div class="tip" class:on={!!shown} aria-hidden="true" style:--x={lastHover / Math.max(1, chartDays.length - 1)}>
								{#if metric === 'students'}
									<strong class="num">{tipDay.students}</strong> students
									<span class="faint">· {tipDay.visitors} visitors · {dayLabel(tipDay.day)}</span>
								{:else}
									<strong class="num">{tipDay.signups}</strong> {tipDay.signups === 1 ? 'sign-up' : 'sign-ups'}
									<span class="faint">· {dayLabel(tipDay.day)}</span>
								{/if}
							</div>
						{/if}
					</div>
				</section>

				<div class="grid">
					<section class="card peek">
						<div class="row">
							<h2>Day by day</h2>
							<button class="all" type="button" onclick={(e) => openFull('days', e)}
								>View all</button
							>
						</div>
						<table>
							<thead
								><tr><th>Day</th><th class="r">Students</th><th class="r">Visitors</th></tr></thead
							>
							<tbody>
								{#each recent.slice(0, PREVIEW) as d (d.day)}
									<tr>
										<td
											>{dayLabel(d.day)}{#if d.day === report.live.day}
												<span class="faint">(so far)</span>{/if}</td
										>
										<td class="r">{d.students}</td>
										<td class="r">{d.visitors}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</section>

					<section class="card peek">
						<div class="row">
							<h2>By month</h2>
							<button class="all" type="button" onclick={(e) => openFull('months', e)}
								>View all</button
							>
						</div>
						<table>
							<thead
								><tr><th>Month</th><th class="r">Students</th><th class="r">Visitors</th></tr
								></thead
							>
							<tbody>
								{#each months.slice(0, PREVIEW) as m (m.month)}
									<tr
										><td>{monthLabel(m.month)}</td><td class="r">{m.students}</td><td class="r"
											>{m.visitors}</td
										></tr
									>
								{/each}
							</tbody>
						</table>
					</section>

					<section class="card peek">
						<div class="row">
							<h2>Schools</h2>
						</div>
						{#if report.schools.length}
							<table>
								<thead><tr><th>School</th><th class="r">All time</th><th class="r">7 days</th><th class="r">30 days</th></tr></thead>
								<tbody>
									{#each report.schools as sc (sc.school)}
										<tr><td>{sc.school}</td><td class="r">{sc.allTime}</td><td class="r">{sc.week}</td><td class="r">{sc.month}</td></tr>
									{/each}
								</tbody>
							</table>
						{:else}
							<p class="muted">No schools yet.</p>
						{/if}
					</section>

					<section class="card peek">
						<div class="row">
							<h2>Pages, {days} days</h2>
							{#if pages.length > PREVIEW}
								<button class="all" type="button" onclick={(e) => openFull('pages', e)}
									>View all</button
								>
							{/if}
						</div>
						{#if pages.length}
							<table>
								<thead><tr><th>Page</th><th class="r">Views</th></tr></thead>
								<tbody>
									{#each pages.slice(0, PREVIEW) as p (p.detail)}
										<tr><td>{PAGE_NAMES[p.detail] ?? p.detail}</td><td class="r">{p.n}</td></tr>
									{/each}
								</tbody>
							</table>
						{:else}
							<p class="muted">No page views yet.</p>
						{/if}
					</section>

					<section class="card peek">
						<div class="row">
							<h2>Features, {days} days</h2>
							{#if features.length > PREVIEW}
								<button class="all" type="button" onclick={(e) => openFull('features', e)}
									>View all</button
								>
							{/if}
						</div>
						{#if features.length}
							<table>
								<thead><tr><th>Feature</th><th class="r">Uses</th></tr></thead>
								<tbody>
									{#each features.slice(0, PREVIEW) as f (f.detail)}
										<tr><td>{FEATURE_NAMES[f.detail] ?? f.detail}</td><td class="r">{f.n}</td></tr>
									{/each}
								</tbody>
							</table>
						{:else}
							<p class="muted">No feature use yet.</p>
						{/if}
					</section>

					<section class="card peek">
						<div class="row"><h2>Unknown attendance codes, {days} days</h2></div>
						{#if codes.length}
							<table>
								<thead><tr><th>Code</th><th class="r">Syncs</th></tr></thead>
								<tbody>
									{#each codes as c (c.detail)}
										<tr><td>{c.detail}</td><td class="r">{c.n}</td></tr>
									{/each}
								</tbody>
							</table>
						{:else}
							<p class="muted">Every code seen has a name.</p>
						{/if}
					</section>

					<section class="card peek">
						<div class="row"><h2>Attendance legend, {days} days</h2></div>
						{#if legend.length}
							<table>
								<thead><tr><th>Code</th><th>Meaning</th><th class="r">Syncs</th></tr></thead>
								<tbody>
									{#each legend as l (l.detail)}
										<tr><td>{l.code}</td><td>{l.lab}</td><td class="r">{l.n}</td></tr>
									{/each}
								</tbody>
							</table>
						{:else}
							<p class="muted">No legend entries yet.</p>
						{/if}
					</section>

					<section class="card peek">
						<div class="row"><h2>Sign-in failures, {days} days</h2></div>
						{#if fails.length}
							<table>
								<thead><tr><th>Route, kind, step, status</th><th class="r">Count</th></tr></thead>
								<tbody>
									{#each fails as f (f.detail)}
										<tr><td class="num fail">{f.detail}</td><td class="r">{f.n}</td></tr>
									{/each}
								</tbody>
							</table>
						{:else}
							<p class="muted">No failed sign-ins or syncs.</p>
						{/if}
					</section>

					<section class="card peek">
						<div class="row">
							<h2>Themes now</h2>
							{#if themes.length > PREVIEW}
								<button class="all" type="button" onclick={(e) => openFull('themes', e)}
									>View all</button
								>
							{/if}
						</div>
						{#if themes.length}
							{@render themeTable(themes.slice(0, PREVIEW))}
						{:else}
							<p class="muted">No accounts yet.</p>
						{/if}
					</section>
				</div>

				{#if tour}
					<section class="card tour">
						<h2>Tour, {days} days</h2>
						<div class="tstats">
							<div><span class="label">Started</span><strong>{fig(tour.started)}</strong></div>
							<div><span class="label">Completed</span><strong>{fig(tour.completed)}</strong></div>
							<div>
								<span class="label">Completion rate</span>
								<strong>{tour.completionRate == null ? '–' : pctOf(tour.completed, tour.started)}</strong>
							</div>
							<div><span class="label">Skipped</span><strong>{fig(tour.skipped)}</strong></div>
							<div>
								<span class="label">Steps seen before skip</span>
								<strong>{tour.avgStepsBeforeSkip == null ? '–' : tour.avgStepsBeforeSkip.toFixed(1)}</strong>
							</div>
							<div>
								<span class="label">Time to finish</span>
								<strong>{secs(tour.avgCompleteMs)}</strong>
							</div>
							<div><span class="label">Replays</span><strong>{fig(tour.replays)}</strong></div>
						</div>
						{#if tour.steps.length}
							<div class="twrap">
								<table>
									<thead>
										<tr>
											<th>Step</th>
											<th class="r">Shown</th>
											<th class="r">Avg time</th>
											<th class="r">Next</th>
											<th class="r">Back</th>
											<th class="r">Skip</th>
											<th class="r">Skip rate</th>
										</tr>
									</thead>
									<tbody>
										{#each tour.steps as t (t.step)}
											<tr>
												<td>{t.step + 1}. {TOUR_STEPS[t.step] ?? 'Step'}</td>
												<td class="r">{t.shown}</td>
												<td class="r">{secs(t.shown ? t.ms / t.shown : null)}</td>
												<td class="r">{t.next}</td>
												<td class="r">{t.back}</td>
												<td class="r">{t.skip}</td>
												<td class="r">{pctOf(t.skip, t.shown)}</td>
											</tr>
										{/each}
									</tbody>
								</table>
							</div>
						{:else}
							<p class="muted">No tour views yet.</p>
						{/if}
					</section>
				{/if}

				{#if ins}
					<section class="card">
						<h2>Engagement, {days} days</h2>
						<div class="tstats">
							<div><span class="label">Students a day, average</span><strong>{ins.usage.dau == null ? '–' : fig(Math.round(ins.usage.dau))}</strong></div>
							<div><span class="label">Weekly active</span><strong>{fig(ins.usage.wau)}</strong></div>
							<div><span class="label">Monthly active</span><strong>{fig(ins.usage.mau)}</strong></div>
							<div><span class="label">Stickiness, daily over monthly</span><strong>{ratio(ins.usage.stickiness)}</strong></div>
							<div><span class="label">Installed app</span><strong>{share(ins.active.display, 'pwa')}</strong></div>
							<div><span class="label">On a phone</span><strong>{share(ins.active.device, 'phone')}</strong></div>
							<div>
								<span class="label">Sample data to account</span><strong>{ratio(ins.sample.rate)}</strong>
								<span class="faint note">{fig(ins.sample.converted)} of {fig(ins.sample.started)}</span>
							</div>
						</div>
						<div class="split">
							<table>
								<thead><tr><th>Mode</th><th class="r">Browser days</th><th class="r">Share</th></tr></thead>
								<tbody>
									{#each Object.keys(MODE_NAMES) as k (k)}
										<tr><td>{MODE_NAMES[k]}</td><td class="r">{fig(ins.active.mode[k] ?? 0)}</td><td class="r">{share(ins.active.mode, k)}</td></tr>
									{/each}
								</tbody>
							</table>
							{#if ins.gradeLevels.length}
								<table>
									<thead><tr><th>Grade</th><th class="r">Students, latest week</th></tr></thead>
									<tbody>
										{#each ins.gradeLevels as g (g.level)}
											<tr><td>{g.level}</td><td class="r">{fig(g.n)}</td></tr>
										{/each}
									</tbody>
								</table>
							{:else}
								<p class="muted">No grade levels yet.</p>
							{/if}
						</div>
					</section>

					<div class="grid">
						<section class="card peek">
							<div class="row"><h2>Sign-up funnel, {days} days</h2></div>
							<div class="blist">
								{#each ins.funnel as f (f.step)}
									<div class="frow wide">
										<span>{f.step}</span>
										<span class="fbar"><i style:width="{(f.n / funnelTop) * 100}%"></i></span>
										<span class="r num">{fig(f.n)}</span>
										<span class="r num faint">{f.rate == null ? '' : ratio(f.rate)}</span>
									</div>
								{/each}
							</div>
							<p class="faint small">
								Sign-ins: {fig(ins.login.ok)} on the first try, {fig(ins.login.okRetry)} after a wrong password, {fig(ins.login.gaveUp)} gave up.
							</p>
							<h3>Sign-up to first grades</h3>
							{@render bars(ins.firstGrades)}
						</section>

						<section class="card peek">
							<div class="row"><h2>Retention by sign-up week</h2></div>
							{#if ins.cohorts.length}
								<table class="cohorts">
									<thead>
										<tr>
											<th>Week of</th><th class="r">Size</th>
											{#each RETENTION_WEEKS as k (k)}<th class="r">Week {k}</th>{/each}
										</tr>
									</thead>
									<tbody>
										{#each ins.cohorts as c (c.week)}
											<tr>
												<td>{dayLabel(c.week)}</td>
												<td class="r">{c.size}</td>
												{#each RETENTION_WEEKS as k (k)}
													{@const v = c.ret[k] ?? null}
													<td class="r cell" style:--a={v ?? 0}>{ratio(v)}</td>
												{/each}
											</tr>
										{/each}
									</tbody>
								</table>
							{:else}
								<p class="muted">No cohorts yet.</p>
							{/if}
						</section>

						<section class="card peek">
							<div class="row"><h2>Sync health, {days} days</h2></div>
							<div class="tstats">
								<div><span class="label">Success rate</span><strong>{ratio(ins.sync.rate)}</strong></div>
								<div><span class="label">Finished</span><strong>{fig(ins.sync.ok)}</strong></div>
								<div><span class="label">Failed</span><strong>{fig(ins.sync.failed)}</strong></div>
							</div>
							<table>
								<thead><tr><th>Took</th><th class="r">Account</th><th class="r">Background</th></tr></thead>
								<tbody>
									{#each SYNC as b (b)}
										<tr>
											<td class="num">{b}</td>
											<td class="r">{fig(ins.sync.ms.find((r) => r.key === 'account')?.buckets[b] ?? 0)}</td>
											<td class="r">{fig(ins.sync.ms.find((r) => r.key === 'background')?.buckets[b] ?? 0)}</td>
										</tr>
									{/each}
								</tbody>
							</table>
							<h3>Failures by hour, Plano time</h3>
							<div class="hours" role="img" aria-label="Sync failures by hour of day. The same failures by error are in the table below.">
								{#each ins.sync.hours as n, h (h)}
									<i title="{hh(h)}: {n}" style:height="{(n / hourTop) * 100}%"></i>
								{/each}
							</div>
							<div class="hlabels faint" aria-hidden="true"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>
							{#if ins.sync.codes.length}
								<table>
									<thead><tr><th>Where, error</th><th class="r">Count</th></tr></thead>
									<tbody>
										{#each ins.sync.codes as c (c.key)}
											<tr><td class="num fail">{c.key}</td><td class="r">{c.n}</td></tr>
										{/each}
									</tbody>
								</table>
							{/if}
						</section>

						<section class="card peek">
							<div class="row"><h2>Background sync, {days} days</h2></div>
							<div class="tstats">
								<div><span class="label">Cron runs</span><strong>{fig(ins.cron.runs)}</strong></div>
								<div><span class="label">Skyward down, minutes</span><strong>{fig(ins.cron.outageMinutes)}</strong></div>
								<div><span class="label">Students hit by it</span><strong>{fig(ins.cron.outageUsers)}</strong></div>
								<div><span class="label">Alerts delivered</span><strong>{fig(ins.push.delivered)}</strong></div>
							</div>
							<h3>New grades found in one sync</h3>
							{@render bars(ins.cron.grades)}
							<h3>Sign-up Skyward check</h3>
							{@render bars(ins.loginTiming.ms)}
							{#if ins.loginTiming.codes.length}
								<table>
									<thead><tr><th>Failed with</th><th class="r">Count</th></tr></thead>
									<tbody>
										{#each ins.loginTiming.codes as c (c.key)}
											<tr><td class="num fail">{c.key}</td><td class="r">{c.n}</td></tr>
										{/each}
									</tbody>
								</table>
							{/if}
						</section>

						<section class="card peek">
							<div class="row"><h2>Slow requests, {days} days</h2></div>
							{#if ins.slow.length}
								<div class="twrap">
									<table>
										<thead><tr><th>Route</th>{#each SLOW as b (b)}<th class="r">{b}</th>{/each}</tr></thead>
										<tbody>
											{#each ins.slow as r (r.key)}
												<tr><td class="num fail">{r.key}</td>{#each SLOW as b (b)}<td class="r">{r.buckets[b] ?? 0}</td>{/each}</tr>
											{/each}
										</tbody>
									</table>
								</div>
							{:else}
								<p class="muted">Nothing took over a second.</p>
							{/if}
						</section>

						<section class="card peek">
							<div class="row"><h2>Browser errors, {days} days</h2></div>
							{#if ins.clientErrors.length}
								<table>
									<thead><tr><th>Page</th><th class="r">Errors</th></tr></thead>
									<tbody>
										{#each ins.clientErrors as c (c.key)}
											<tr><td>{c.key}</td><td class="r">{c.n}</td></tr>
										{/each}
									</tbody>
								</table>
							{:else}
								<p class="muted">No browser errors.</p>
							{/if}
						</section>

						<section class="card peek">
							<div class="row"><h2>Time on each tab, {days} days</h2></div>
							{#if ins.dwell.length}
								<div class="twrap">
									<table>
										<thead><tr><th>Tab</th>{#each DWELL as b (b)}<th class="r">{b}</th>{/each}</tr></thead>
										<tbody>
											{#each ins.dwell as r (r.key)}
												<tr><td>{PAGE_NAMES[r.key] ?? r.key}</td>{#each DWELL as b (b)}<td class="r">{r.buckets[b] ?? 0}</td>{/each}</tr>
											{/each}
										</tbody>
									</table>
								</div>
							{:else}
								<p class="muted">No tab visits yet.</p>
							{/if}
						</section>

						<section class="card peek">
							<div class="row"><h2>Popups, {days} days</h2></div>
							<table>
								<thead><tr><th>Popup</th><th class="r">Acted</th><th class="r">Closed</th><th class="r">Never again</th></tr></thead>
								<tbody>
									{#each ins.popups as p (p.name)}
										<tr><td>{POPUP_NAMES[p.name] ?? p.name}</td><td class="r">{p.act}</td><td class="r">{p.dismiss}</td><td class="r">{p.never}</td></tr>
									{/each}
								</tbody>
							</table>
							<p class="faint small">Feedback sent: {fig(ins.feedbackSent)}. Release notes read: {fig(ins.releaseSeen)}.</p>
						</section>

						<section class="card peek">
							<div class="row"><h2>Alerts, {days} days</h2></div>
							<table>
								<thead><tr><th>Permission answer</th><th class="r">Count</th></tr></thead>
								<tbody>
									{#each [['granted', 'Allowed'], ['denied', 'Blocked'], ['default', 'No answer']] as [k, lab] (k)}
										<tr><td>{lab}</td><td class="r">{ins.push.perm[k ?? ''] ?? 0}</td></tr>
									{/each}
								</tbody>
							</table>
							<h3>New grade to alert tapped</h3>
							{@render bars(ins.push.opens)}
						</section>

						<section class="card peek">
							<div class="row"><h2>Class popups, {days} days</h2></div>
							{#if ins.courseOpens.length}
								<table>
									<thead><tr><th>Opened</th><th class="r">Count</th></tr></thead>
									<tbody>
										{#each ins.courseOpens as c (c.key)}
											<tr><td>{courseFrom(c.key)}</td><td class="r">{c.n}</td></tr>
										{/each}
									</tbody>
								</table>
							{:else}
								<p class="muted">No class popups opened yet.</p>
							{/if}
						</section>
					</div>

					<section class="card">
						<h2>New grades by weekday and hour, {days} days</h2>
						<div
							class="heat"
							role="img"
							aria-label={busiest ? `New grades by weekday and hour in Plano time. Busiest: ${WEEKDAYS[busiest.d]} ${hh(busiest.h)}, ${busiest.n} grades.` : 'No new grades yet.'}
						>
							{#each ins.gradesAt as row, d (d)}
								<span class="hday faint">{WEEKDAYS[d]}</span>
								{#each row as n, h (h)}
									<i title="{WEEKDAYS[d]} {hh(h)}: {n}" style:--a={n / heatTop}></i>
								{/each}
							{/each}
						</div>
						<div class="hlabels heatx faint" aria-hidden="true"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>
					</section>
				{/if}

			</div>
		{:else if loading}
			<div class="kpis" role="status" aria-label="Loading usage">
				<div class="card hero">
					<i class="skeleton line small"></i>
					<i class="skeleton big-num"></i>
					<i class="skeleton line small"></i>
				</div>
				{#each [0, 1, 2, 3, 4, 5, 6, 7] as i (i)}
					<div class="card tile">
						<i class="skeleton line small"></i>
						<i class="skeleton line med"></i>
					</div>
				{/each}
			</div>
		{/if}
			</div>
			<i class="fade bottom pgfade" class:on={cues.more} aria-hidden="true"></i>
		</div>
		<!-- outside the scroller, dopamine mode masks it and would clip a fixed popup to its box -->
		{#if full && report}
			<Sheet bind:panel onclose={closeFull} labelledby="usage-full-title" width="880px" maxh="min(85vh, 760px)" pad="18px 20px">
				<div class="phead">
					<h2 id="usage-full-title">{FULL_TITLES[full]}</h2>
					<button class="close" type="button" onclick={closeFull} aria-label="Close"
						><Icon name="x" size={18} /></button
					>
				</div>
				<div class="scroll">
					{#if full === 'days'}
						<table class="wide">
							<thead>
								<tr>
									<th>Day</th>
									<th class="r">Students</th>
									<th class="r">Visitors</th>
									<th class="r">Page views</th>
									<th class="r">Sign-ups</th>
									<th class="r">Sign-ins</th>
									<th class="r">Opens</th>
									<th class="r">Syncs: account</th>
									<th class="r">background</th>
								</tr>
							</thead>
							<tbody>
								{#each recent as d (d.day)}
									<tr>
										<td
											>{dayLabel(d.day)}{#if d.day === report.live.day}
												<span class="faint">(so far)</span>{/if}</td
										>
										<td class="r">{d.students}</td>
										<td class="r">{d.visitors}</td>
										<td class="r">{d.pageviews}</td>
										<td class="r">{d.signups}</td>
										<td class="r">{d.signins}</td>
										<td class="r">{d.opens}</td>
										<td class="r">{d.syncAccount}</td>
										<td class="r">{d.syncBackground}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					{:else if full === 'months'}
						<table>
							<thead
								><tr><th>Month</th><th class="r">Students</th><th class="r">Visitors</th></tr
								></thead
							>
							<tbody>
								{#each months as m (m.month)}
									<tr
										><td>{monthLabel(m.month)}</td><td class="r">{m.students}</td><td class="r"
											>{m.visitors}</td
										></tr
									>
								{/each}
							</tbody>
						</table>
					{:else if full === 'pages'}
						<table>
							<thead><tr><th>Page</th><th class="r">Views</th></tr></thead>
							<tbody>
								{#each pages as p (p.detail)}
									<tr><td>{PAGE_NAMES[p.detail] ?? p.detail}</td><td class="r">{p.n}</td></tr>
								{/each}
							</tbody>
						</table>
					{:else if full === 'themes'}
						{@render themeTable(themes)}
					{:else}
						<table>
							<thead><tr><th>Feature</th><th class="r">Uses</th></tr></thead>
							<tbody>
								{#each features as f (f.detail)}
									<tr><td>{FEATURE_NAMES[f.detail] ?? f.detail}</td><td class="r">{f.n}</td></tr
									>
								{/each}
							</tbody>
						</table>
						<p class="faint small">Counted once per page view, not once per keystroke.</p>
					{/if}
				</div>
			</Sheet>
		{/if}
	</div>
{/if}

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: 16px;
		flex: 1;
		min-height: 0;
	}
	.head {
		display: flex;
		justify-content: space-between;
		align-items: flex-end;
		gap: 12px;
		flex-wrap: wrap;
	}
	/* the header stays put and only the body scrolls, same as the activity page */
	.bodywrap {
		position: relative;
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 0;
	}
	.scroller {
		display: flex;
		flex-direction: column;
		gap: 16px;
		flex: 1;
		min-height: 0;
		overflow-y: auto;
	}
	.fade {
		position: absolute;
		left: 0;
		right: 0;
		height: 28px;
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
		background: linear-gradient(to top, var(--bg), transparent);
	}
	.sub {
		margin: 4px 0 0;
	}
	.seg {
		display: flex;
		gap: 6px;
	}
	.cmeta { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; justify-content: flex-end; }
	.seg.mini .btn { padding: 6px 12px; font-size: var(--fs-xs); }
	.body {
		display: flex;
		flex-direction: column;
		gap: 16px;
		transition: opacity 0.2s ease;
	}
	.body.stale {
		opacity: 0.55;
	}
	.row {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 12px;
		margin-bottom: 12px;
	}
	.small {
		font-size: var(--fs-sm);
	}
	h2 {
		margin-bottom: 10px;
	}
	.row h2 {
		margin: 0;
	}

	.kpis {
		display: grid;
		grid-template-columns: 1.4fr repeat(4, 1fr);
		gap: 12px;
	}
	/* hero spans both rows so eight tiles fill a 4 by 2 block beside it */
	.kpis .hero {
		grid-row: span 2;
		justify-content: center;
	}
	.kpis .card {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.kpis i.line {
		display: block;
		height: 12px;
	}
	.kpis i.line.small {
		width: 110px;
	}
	.kpis i.line.med {
		width: 140px;
		height: 14px;
	}
	.kpis i.big-num {
		display: block;
		height: 34px;
		width: 140px;
		border-radius: 10px;
		margin: 2px 0;
	}
	.label {
		font-size: var(--fs-sm);
		color: var(--text-2);
	}
	.value {
		font-weight: 600;
		font-variant-numeric: proportional-nums lining-nums;
		font-size: var(--fs-2xl);
		line-height: 1.1;
		letter-spacing: var(--ls-2xl);
	}
	.hero .value {
		font-size: 2.4rem;
		letter-spacing: var(--ls-3xl);
	}
	.note {
		font-size: var(--fs-sm);
	}

	/* top padding holds the tooltip so it sits inside the chart, not above it where the card clips it */
	.chart {
		position: relative;
		height: 160px;
		padding-top: 48px;
	}
	.peakline {
		position: absolute;
		inset: 48px 0 auto 0;
		border-top: 1px solid var(--border);
	}
	.peakline span {
		position: absolute;
		right: 0;
		top: -16px;
		font-size: var(--fs-xs);
		color: var(--text-3);
	}
	.cols {
		display: flex;
		align-items: flex-end;
		justify-content: center;
		gap: 2px;
		height: 100%;
		border-bottom: 1px solid var(--border);
	}
	/* hit area is the full slot height so short bars are easy to click */
	/* no max-width, flex:1 1 0 splits the row evenly for 7 or 90 bars */
	.slot {
		flex: 1 1 0;
		height: 100%;
		display: flex;
		align-items: flex-end;
		padding: 0;
		border: 0;
		background: none;
		cursor: default;
	}
	.slot i {
		display: block;
		width: 100%;
		min-height: 0;
		background: var(--text-3);
		border-radius: 4px 4px 0 0;
		transform-origin: bottom;
		/* bars grow up from the baseline when the range changes, the cols are keyed on days */
		animation: barin 0.5s cubic-bezier(0.2, 0.7, 0.2, 1) both;
		animation-delay: calc(var(--i) * 6ms);
		transition: background-color 0.15s ease;
	}
	.slot.today i {
		background: var(--text);
	}
	.slot:hover i,
	.slot:focus-visible i {
		background: var(--text-2);
	}
	.slot.today:hover i,
	.slot.today:focus-visible i {
		background: var(--text);
	}
	.slot:focus-visible {
		outline: 2px solid var(--text-3);
		outline-offset: 2px;
	}
	.tip {
		position: absolute;
		top: 0;
		left: calc(var(--x) * 100%);
		/* slides from left-aligned at the first bar to right-aligned at the last, so it never pokes out the sides */
		translate: calc(var(--x) * -100%) 0;
		white-space: nowrap;
		pointer-events: none;
		padding: 6px 10px;
		border-radius: 8px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		font-size: var(--fs-sm);
		opacity: 0;
		/* pops in from its bottom edge like the line chart tips, then slides along with the pointer from bar to bar */
		scale: 0.75;
		transform-origin: bottom;
		transition:
			left 0.28s cubic-bezier(0.34, 1.3, 0.5, 1),
			translate 0.28s cubic-bezier(0.34, 1.3, 0.5, 1),
			scale 0.22s cubic-bezier(0.34, 1.56, 0.64, 1),
			opacity 0.12s ease;
	}
	.tip.on {
		opacity: 1;
		scale: 1;
	}
	@keyframes barin {
		from { transform: scaleY(0); }
	}
	:global(:root[data-motion='reduce']) .slot i, :global(:root[data-motion='reduce']) .tip { transition: none; animation: none; }

	.grid {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: 12px;
		align-items: start;
	}
	.peek .row {
		margin-bottom: 8px;
	}
	.peek td {
		padding: 7px 10px;
	}
	.fail { overflow-wrap: anywhere; }
	.tour h2 {
		margin-bottom: 10px;
	}
	.tstats {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
		gap: 12px;
		margin-bottom: 12px;
	}
	.tstats div {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.tstats strong {
		font-size: var(--fs-lg);
	}
	.twrap {
		overflow-x: auto;
	}
	h3 { margin: 14px 0 8px; font-size: var(--fs-sm); color: var(--text-2); font-weight: 500; }
	.split { display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px; align-items: start; }
	.blist { display: flex; flex-direction: column; gap: 6px; }
	.frow {
		display: grid;
		grid-template-columns: 64px 1fr 48px;
		align-items: center;
		gap: 10px;
		font-size: var(--fs-sm);
	}
	.frow.wide { grid-template-columns: 110px 1fr 48px 40px; }
	.fbar { height: 10px; border-radius: 999px; background: var(--surface-2); overflow: hidden; }
	.fbar i { display: block; height: 100%; background: var(--text-3); border-radius: 999px; }
	.cohorts .cell { background: color-mix(in srgb, var(--text) calc(var(--a) * 40%), transparent); }
	.hours {
		display: flex;
		align-items: flex-end;
		gap: 2px;
		height: 60px;
		border-bottom: 1px solid var(--border);
	}
	.hours i { flex: 1 1 0; background: var(--text-3); border-radius: 3px 3px 0 0; }
	.hlabels { display: flex; justify-content: space-between; font-size: var(--fs-xs); margin-top: 4px; }
	.heat {
		display: grid;
		grid-template-columns: 36px repeat(24, 1fr);
		gap: 2px;
		align-items: center;
	}
	.heat i {
		display: block;
		aspect-ratio: 1;
		border-radius: 3px;
		background: color-mix(in srgb, var(--text) calc(var(--a) * 85%), var(--surface-2));
	}
	.hday { font-size: var(--fs-xs); }
	.heatx { margin-left: 38px; }
	.all {
		padding: 2px 4px;
		border: 0;
		background: none;
		color: var(--text-2);
		font: inherit;
		font-size: var(--fs-sm);
		text-decoration: underline;
		cursor: pointer;
	}
	.all:hover {
		color: var(--text);
	}
	.all:focus-visible {
		outline: 2px solid var(--text-3);
		outline-offset: 2px;
		border-radius: 4px;
	}

	.phead {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-bottom: 10px;
	}
	.phead h2 {
		margin: 0;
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
		overflow: auto;
	}
	.scroll table.wide {
		min-width: 720px;
	}
	/* header stays put while a long table scrolls under it, so the columns stay labelled */
	.scroll th {
		position: sticky;
		top: 0;
		padding-top: 8px;
		background: var(--surface);
	}

	@media (max-width: 1100px) {
		.kpis {
			grid-template-columns: repeat(3, 1fr);
		}
		.kpis .hero {
			grid-column: 1 / -1;
			grid-row: auto;
		}
	}
	@media (max-width: 760px) {
		.seg .btn, .seg.mini .btn { min-height: 44px; }
		.kpis {
			grid-template-columns: repeat(2, 1fr);
		}
		.grid,
		.split {
			grid-template-columns: 1fr;
		}
	}
	@media (max-width: 760px) {
		.close { display: none; }
	}

	.mobile-only {
		display: none;
	}
	.tipwrap {
		position: relative;
		display: inline-block;
		vertical-align: middle;
		margin-left: 4px;
	}
	.info {
		display: grid;
		place-items: center;
		padding: 4px;
		background: none;
		border: 0;
		border-radius: 999px;
		color: var(--text-3);
		transition: color 0.2s ease;
	}
	.info:hover,
	.info:focus-visible {
		color: var(--text);
	}
	/* opens on hover or keyboard focus, a tap on a phone focuses the button so it opens there too */
	.howto {
		position: absolute;
		top: calc(100% + 6px);
		left: 0;
		z-index: 20;
		width: min(340px, 80vw);
		padding: 12px 14px;
		font-size: var(--fs-sm);
		font-weight: 400;
		line-height: 1.5;
		letter-spacing: 0;
		color: var(--text-2);
		text-align: left;
		opacity: 0;
		visibility: hidden;
		transform: translateY(-4px);
		transition:
			opacity 0.2s ease,
			transform 0.2s ease,
			visibility 0.2s;
		pointer-events: none;
	}
	.tipwrap:hover .howto,
	.tipwrap:focus-within .howto {
		opacity: 1;
		visibility: visible;
		transform: none;
	}
	.htitle {
		display: flex;
		align-items: flex-start;
		gap: 10px;
	}
	.back {
		display: none;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 44px;
		margin: -6px -8px 0 -14px;
		color: var(--text-2);
		flex: none;
	}

	@media (max-width: 760px) {
		.mobile-only {
			display: flex;
		}
	}
</style>
