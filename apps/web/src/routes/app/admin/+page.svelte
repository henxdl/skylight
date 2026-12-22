<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { showToast } from '$lib/toast.svelte';
	import { onMount, tick } from 'svelte';
	import { bucketLabel, msBuckets, RETENTION_WEEKS, summarizeInsights, summarizeTour, WEEKDAYS, type AnalyticsReport, type BucketRow } from '@skylight/core';
	import { analyticsCache } from '$lib/adminCache';
	import Icon from '$lib/components/Icon.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { ms } from '$lib/motion';
	import { fly } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { scrollCues } from '$lib/scrollCues.svelte';
	import { apiCall, ApiError, errText } from '$lib/state.svelte';
	import { isTheme, themeInfo } from '$lib/themes';

	let scroller = $state<HTMLDivElement | null>(null);
	const cues = scrollCues(() => scroller);

	// access is gated server-side via ADMIN_USERNAMES, not in this component
	// 0 is all time
	const RANGES = [7, 30, 0] as const;
	const span = (d: number): string => (d ? `Last ${d} days` : 'All time');
	let days = $state<(typeof RANGES)[number]>(30);
	let raw = $state<AnalyticsReport | null>(null);
	let noWeekends = $state(false);
	// week and month uniques are filed under a monday or the 1st, so they stay even when that lands on a weekend
	const weekend = (r: AnalyticsReport['rows'][number]): boolean =>
		!(r.event === 'unique' && /:(week|month)$/.test(r.detail)) && [0, 6].includes(new Date(`${r.day}T12:00:00Z`).getUTCDay());
	const report = $derived(raw && noWeekends ? { ...raw, rows: raw.rows.filter((r) => !weekend(r)) } : raw);
	let loading = $state(true);
	let denied = $state(false);

	// every range is fetched when the tab opens, so switching ranges never waits
	async function fetchRange(d: (typeof RANGES)[number]) {
		try {
			const r = await apiCall<AnalyticsReport>('GET', `/app/api/admin/analytics?days=${d}`);
			analyticsCache.set(d, r);
			if (d === days) {
				raw = r;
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
		raw = cached ?? null;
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
	type KV = { key: string; n: number };

	const table = $derived.by<Day[]>(() => {
		if (!report) return [];
		const r = report;
		const out = new Map<string, Day>();
		for (let t = Date.parse(`${r.from}T12:00:00Z`); ; t += 86_400_000) {
			const d = new Date(t).toISOString().slice(0, 10);
			if (noWeekends && [0, 6].includes(new Date(t).getUTCDay())) {
				if (d >= r.to) break;
				continue;
			}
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

	const SIGNAL_NAMES: Record<string, string> = { dnt: 'Do Not Track', gpc: 'Global Privacy Control', both: 'Both' };
	const signals = $derived(totals('privacy-signal'));
	const LEAVE_NAMES: Record<string, string> = { 'not-needed': "Don't need it", graduated: 'Graduated or left PISD', privacy: 'Privacy or security', broken: 'Broken or wrong', 'skyward-fine': 'Skyward is fine', other: 'Something else' };
	const leaves = $derived(totals('leave'));
	function totals(event: string): KV[] {
		if (!report) return [];
		const sum = new Map<string, number>();
		for (const row of report.rows)
			if (row.event === event && row.day >= report.from)
				sum.set(row.detail, (sum.get(row.detail) ?? 0) + row.n);
		return [...sum].map(([key, n]) => ({ key, n })).sort((a, b) => b.n - a.n);
	}
	const pages = $derived(totals('pageview'));
	const features = $derived(totals('feature'));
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
	const pageName = (k: string) => PAGE_NAMES[k] ?? k;
	const featureName = (k: string) => FEATURE_NAMES[k] ?? k;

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
	const PERMS = [['granted', 'Allowed'], ['denied', 'Blocked'], ['default', 'No answer']] as const;
	const total = (rec: Record<string, number>) => Object.values(rec).reduce((a, n) => a + n, 0);
	const share = (rec: Record<string, number>, k: string) => pctOf(rec[k] ?? 0, total(rec));
	const ratio = (v: number | null) => (v == null ? '–' : `${Math.round(v * 100)}%`);
	const courseFrom = (k: string) => (k === 'plain' ? 'From a list' : `From an alert, ${k.slice(6)}`);
	const funnelTop = $derived(Math.max(1, ...(ins?.funnel.map((f) => f.n) ?? [])));
	const phoneTop = $derived(Math.max(1, ...(ins?.phone.map((f) => f.n) ?? [])));
	// redeem is counted server-side, so a step can outrun the one before it
	const drop = (v: number | null) => (v == null ? '' : ratio(Math.max(0, 1 - v)));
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
	const spark = $derived.by(() => {
		const v = chartDays.map((d) => d.signups);
		if (v.length < 2) return '';
		const top = Math.max(1, ...v);
		return v.map((n, i) => `${(i / (v.length - 1)) * 100},${23 - (n / top) * 22}`).join(' ');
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

	const SECTIONS = [
		{ id: 'overview', lab: 'Overview' },
		{ id: 'growth', lab: 'Growth' },
		{ id: 'usage', lab: 'Usage' },
		{ id: 'reliability', lab: 'Reliability' },
		{ id: 'audience', lab: 'Audience' }
	] as const;
	type Tab = (typeof SECTIONS)[number]['id'];
	const TAB_KEY = 'skylight:admin-tab';
	let tab = $state<Tab>(
		((): Tab => {
			try {
				const v = sessionStorage.getItem(TAB_KEY);
				if (SECTIONS.some((x) => x.id === v)) return v as Tab;
			} catch {
				/* blocked; starts on the overview */
			}
			return 'overview';
		})()
	);
	function go(id: Tab) {
		tab = id;
		scroller?.scrollTo({ top: 0 });
		try {
			sessionStorage.setItem(TAB_KEY, id);
		} catch {
			/* blocked; stays for this visit */
		}
	}

	// cards preview a few rows, "See all" opens the table in a popup so each card stays short
	type Full = 'days' | 'months' | 'pages' | 'features' | 'themes' | 'schools' | 'fails' | 'errors' | 'slow' | 'dwell' | 'syncCodes' | 'loginCodes' | 'courses';
	const FULL_TITLES: Record<Full, string> = {
		days: 'Day by day',
		months: 'By month',
		pages: 'Pages',
		features: 'Features',
		themes: 'Themes now',
		schools: 'Schools',
		fails: 'Sign-in failures',
		errors: 'Browser errors',
		slow: 'Slow requests',
		dwell: 'Time on each tab',
		syncCodes: 'Sync failures by error',
		loginCodes: 'Sign-up check failures',
		courses: 'Class popups'
	};
	const themes = $derived(report?.themes ?? []);
	const themeTotal = $derived(themes.reduce((a, t) => a + t.n, 0));
	// '' is an account that never changed it, so it's still on the default
	const themeName = (id: string) =>
		id === '' ? `${themeInfo('dark').label} (never changed)` : isTheme(id) ? themeInfo(id).label : id;
	const PREVIEW = 6;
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

{#snippet ch(title: string, meta: string | null, which: Full | null = null, count = 0)}
	<div class="ch">
		<h3 class="ct">{title}</h3>
		{#if which && count > PREVIEW}
			<button class="all" type="button" onclick={(e) => openFull(which, e)}>See all {count}</button>
		{:else if meta}
			<span class="faint meta">{meta}</span>
		{/if}
	</div>
{/snippet}

{#snippet none()}
	<p class="empty muted">No data yet.</p>
{/snippet}

{#snippet bars(list: Array<{ bucket: string; n: number }>)}
	{@const top = Math.max(1, ...list.map((b) => b.n))}
	<div class="blist">
		{#each list as b (b.bucket)}
			<div class="frow"><span class="num">{bucketLabel(b.bucket)}</span><span class="fbar"><i style:width="{(b.n / top) * 100}%"></i></span><span class="r num">{fig(b.n)}</span></div>
		{/each}
	</div>
{/snippet}

{#snippet kv(rows: readonly KV[], head: string, unit: string, name: (k: string) => string, mono = false)}
	<div class="twrap">
		<table>
			<thead><tr><th>{head}</th><th class="r">{unit}</th></tr></thead>
			<tbody>
				{#each rows as r (r.key)}
					<tr><td class:mono>{name(r.key)}</td><td class="r num">{fig(r.n)}</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
{/snippet}

{#snippet buckets(rows: readonly BucketRow[], cols: readonly string[], head: string, name: (k: string) => string, mono = false)}
	<div class="twrap">
		<table>
			<thead><tr><th>{head}</th>{#each cols as b (b)}<th class="r">{bucketLabel(b)}</th>{/each}</tr></thead>
			<tbody>
				{#each rows as r (r.key)}
					<tr><td class:mono>{name(r.key)}</td>{#each cols as b (b)}<td class="r num">{r.buckets[b] ?? 0}</td>{/each}</tr>
				{/each}
			</tbody>
		</table>
	</div>
{/snippet}

{#snippet stat(label: string, value: string, note: string | null = null)}
	<div class="st">
		<span class="label">{label}</span>
		<strong class="num">{value}</strong>
		{#if note}<span class="faint note">{note}</span>{/if}
	</div>
{/snippet}

{#snippet monthTable(rows: typeof months)}
	<div class="twrap">
		<table>
			<thead><tr><th>Month</th><th class="r">Students</th><th class="r">Visitors</th></tr></thead>
			<tbody>
				{#each rows as m (m.month)}
					<tr><td>{monthLabel(m.month)}</td><td class="r num">{m.students}</td><td class="r num">{m.visitors}</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
{/snippet}

{#snippet schoolTable(rows: NonNullable<typeof report>['schools'])}
	<div class="twrap">
		<table>
			<thead><tr><th>School</th><th class="r">All time</th><th class="r">7 days</th><th class="r">30 days</th></tr></thead>
			<tbody>
				{#each rows as sc (sc.school)}
					<tr><td>{sc.school}</td><td class="r num">{sc.allTime}</td><td class="r num">{sc.week}</td><td class="r num">{sc.month}</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
{/snippet}


{#snippet themeTable(rows: typeof themes)}
	<div class="twrap">
		<table>
			<thead><tr><th>Theme</th><th class="r">Accounts</th><th class="r">Share</th></tr></thead>
			<tbody>
				{#each rows as t (t.theme)}
					<tr><td>{themeName(t.theme)}</td><td class="r num">{t.n}</td><td class="r num">{pctOf(t.n, themeTotal)}</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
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
			</div>
			<div class="hctl">
			<button class="btn wkd" type="button" class:primary={noWeekends} aria-pressed={noWeekends} onclick={() => (noWeekends = !noWeekends)}>Hide weekends</button>
			<div class="seg" role="radiogroup" aria-label="Range">
				{#each RANGES as r (r)}
					<button
						class="btn"
						class:primary={days === r}
						role="radio"
						aria-checked={days === r}
						onclick={() => (days = r)}>{r ? `${r} days` : 'All time'}</button
					>
				{/each}
			</div>
			</div>
		</header>
		{#if report}
			<div class="chips" role="tablist" aria-label="Sections">
				{#each SECTIONS as s (s.id)}
					<button class="chip" type="button" role="tab" aria-selected={tab === s.id} onclick={() => go(s.id)}>{s.lab}</button>
				{/each}
			</div>
		{/if}
		<div class="bodywrap">
			<i class="fade top pgfade" class:on={cues.past} aria-hidden="true"></i>
			<div class="scroller edges" class:fdt={cues.past} class:fdb={cues.more} bind:this={scroller}>
		{#if report && ins}
			<div class="body" class:stale={loading}>
				{#if tab === 'overview'}
				<div class="tabpane" in:fly={{ y: 8, duration: ms(220), easing: cubicOut }}>
				<section class="kpis" aria-label="Key numbers">
					<div class="card tile">
						<span class="label">Students today</span>
						<strong class="value">{fig(report.live.today.student)}</strong>
						<span class="faint note">{fig(report.live.today.visitor)} visitors</span>
					</div>
					<div class="card tile">
						<span class="label">Weekly active</span>
						<strong class="value">{fig(report.live.weekStudents)}</strong>
						<span class="faint note">Last 7 days</span>
					</div>
					<div class="card tile">
						<span class="label">Monthly active</span>
						<strong class="value">{fig(report.live.activeStudents)}</strong>
						<span class="faint note">Last 30 days</span>
					</div>
					<div class="card tile">
						<span class="label">Students, all time</span>
						<strong class="value">{fig(report.live.allTime.student)}</strong>
						<span class="faint note">{fig(report.live.thisMonth.student)} this month</span>
					</div>
					<div class="card tile">
						<span class="label">Sign-ups</span>
						<strong class="value">{fig(sum('signups'))}</strong>
						{#if spark}
							<svg class="spark" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><polyline points={spark} /></svg>
						{/if}
						<span class="faint note">{span(days)}</span>
					</div>
					<div class="card tile">
						<span class="label">Sync failures</span>
						<strong class="value">{ins.sync.rate == null ? '–' : ratio(1 - ins.sync.rate)}</strong>
						<span class="faint note">{fig(ins.sync.failed)} of {fig(ins.sync.ok + ins.sync.failed)}</span>
					</div>
				</section>

				<section class="card">
					<div class="ch">
						<h2 class="ct">{METRICS[metric]} per day</h2>
						<div class="cmeta">
							<span class="faint meta">{dayLabel(report.from)} to {dayLabel(report.to)}</span>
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

				</div>
				{/if}
				{#if tab === 'growth'}
				<section class="sec tabpane" id="sec-growth" in:fly={{ y: 8, duration: ms(220), easing: cubicOut }} aria-labelledby="sec-growth-h">
					<h2 class="sect" id="sec-growth-h" tabindex="-1">Growth</h2>
					<div class="grid">
						<article class="card c">
							{@render ch('Sign-up funnel', null)}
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
							<h4>Sign-ins</h4>
							<div class="stats">
								{@render stat('First try', fig(ins.login.ok))}
								{@render stat('After a wrong password', fig(ins.login.okRetry))}
								{@render stat('Gave up', fig(ins.login.gaveUp))}
							</div>
						</article>

						<article class="card c">
							{@render ch('Phone', 'Drop-off')}
							<div class="blist">
								{#each ins.phone as f (f.step)}
									<div class="frow wide">
										<span>{f.step}</span>
										<span class="fbar"><i style:width="{(f.n / phoneTop) * 100}%"></i></span>
										<span class="r num">{fig(f.n)}</span>
										<span class="r num faint">{drop(f.rate)}</span>
									</div>
								{/each}
							</div>
							<div class="stats">
								{@render stat(
									'Students on a phone this month',
									pctOf(report.live.thisMonth.mobile, report.live.thisMonth.student),
									`${fig(report.live.thisMonth.mobile)} of ${fig(report.live.thisMonth.student)}`
								)}
							</div>
						</article>

						<article class="card c">
							{@render ch('Sign-up to first grades', null)}
							{@render bars(ins.firstGrades)}
						</article>

						<article class="card c">
							{@render ch('Day by day', null, 'days', recent.length)}
							<div class="twrap">
								<table>
									<thead><tr><th>Day</th><th class="r">Students</th><th class="r">Visitors</th></tr></thead>
									<tbody>
										{#each recent.slice(0, PREVIEW) as d (d.day)}
											<tr>
												<td>{dayLabel(d.day)}{#if d.day === report.live.day} <span class="faint">(so far)</span>{/if}</td>
												<td class="r num">{d.students}</td>
												<td class="r num">{d.visitors}</td>
											</tr>
										{/each}
									</tbody>
								</table>
							</div>
						</article>

						<article class="card c">
							{@render ch('By month', 'All months', 'months', months.length)}
							{@render monthTable(months.slice(0, PREVIEW))}
						</article>

						<article class="card c span">
							{@render ch('Retention by sign-up week', null)}
							{#if ins.cohorts.length}
								<div class="twrap">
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
													<td class="r num">{c.size}</td>
													{#each RETENTION_WEEKS as k (k)}
														{@const v = c.ret[k] ?? null}
														<td class="r num cell" style:--a={v ?? 0}>{ratio(v)}</td>
													{/each}
												</tr>
											{/each}
										</tbody>
									</table>
								</div>
							{:else}
								{@render none()}
							{/if}
						</article>
					</div>
				</section>
				{/if}

				{#if tab === 'usage'}
				<section class="sec tabpane" id="sec-usage" in:fly={{ y: 8, duration: ms(220), easing: cubicOut }} aria-labelledby="sec-usage-h">
					<h2 class="sect" id="sec-usage-h" tabindex="-1">Usage</h2>
					<div class="grid">
						<article class="card c">
							{@render ch('Engagement', null)}
							<div class="stats">
								{@render stat('Students a day, average', ins.usage.dau == null ? '–' : fig(Math.round(ins.usage.dau)))}
								{@render stat('Weekly active', fig(ins.usage.wau))}
								{@render stat('Monthly active', fig(ins.usage.mau))}
								{@render stat('Stickiness, daily over monthly', ratio(ins.usage.stickiness))}
								{@render stat('Sample data to account', ratio(ins.sample.rate), `${fig(ins.sample.converted)} of ${fig(ins.sample.started)}`)}
							</div>
							<div class="twrap">
								<table>
									<thead><tr><th>Mode</th><th class="r">Browser days</th><th class="r">Share</th></tr></thead>
									<tbody>
										{#each Object.keys(MODE_NAMES) as k (k)}
											<tr><td>{MODE_NAMES[k]}</td><td class="r num">{fig(ins.active.mode[k] ?? 0)}</td><td class="r num">{share(ins.active.mode, k)}</td></tr>
										{/each}
									</tbody>
								</table>
							</div>
						</article>

						<article class="card c">
							{@render ch('Pages', null, 'pages', pages.length)}
							{#if pages.length}
								{@render kv(pages.slice(0, PREVIEW), 'Page', 'Views', pageName)}
							{:else}
								{@render none()}
							{/if}
						</article>

						<article class="card c">
							{@render ch('Features', null, 'features', features.length)}
							{#if features.length}
								{@render kv(features.slice(0, PREVIEW), 'Feature', 'Uses', featureName)}
							{:else}
								{@render none()}
							{/if}
						</article>

						<article class="card c">
							{@render ch('Time on each tab', null, 'dwell', ins.dwell.length)}
							{#if ins.dwell.length}
								{@render buckets(ins.dwell.slice(0, PREVIEW), DWELL, 'Tab', pageName)}
							{:else}
								{@render none()}
							{/if}
						</article>

						<article class="card c">
							{@render ch('Popups', null)}
							<div class="twrap">
								<table>
									<thead><tr><th>Popup</th><th class="r">Acted</th><th class="r">Closed</th><th class="r">Never again</th></tr></thead>
									<tbody>
										{#each ins.popups as p (p.name)}
											<tr><td>{POPUP_NAMES[p.name] ?? p.name}</td><td class="r num">{p.act}</td><td class="r num">{p.dismiss}</td><td class="r num">{p.never}</td></tr>
										{/each}
									</tbody>
								</table>
							</div>
							<div class="stats after">
								{@render stat('Feedback sent', fig(ins.feedbackSent))}
								{@render stat('Release notes read', fig(ins.releaseSeen))}
							</div>
						</article>

						<article class="card c">
							{@render ch('Class popups', null, 'courses', ins.courseOpens.length)}
							{#if ins.courseOpens.length}
								{@render kv(ins.courseOpens.slice(0, PREVIEW), 'Opened', 'Count', courseFrom)}
							{:else}
								{@render none()}
							{/if}
						</article>

						{#if tour}
							<article class="card c span">
								{@render ch('Tour', null)}
								<div class="stats">
									{@render stat('Started', fig(tour.started))}
									{@render stat('Completed', fig(tour.completed))}
									{@render stat('Completion rate', tour.completionRate == null ? '–' : pctOf(tour.completed, tour.started))}
									{@render stat('Skipped', fig(tour.skipped))}
									{@render stat('Steps seen before skip', tour.avgStepsBeforeSkip == null ? '–' : tour.avgStepsBeforeSkip.toFixed(1))}
									{@render stat('Time to finish', secs(tour.avgCompleteMs))}
									{@render stat('Replays', fig(tour.replays))}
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
														<td class="r num">{t.shown}</td>
														<td class="r num">{secs(t.shown ? t.ms / t.shown : null)}</td>
														<td class="r num">{t.next}</td>
														<td class="r num">{t.back}</td>
														<td class="r num">{t.skip}</td>
														<td class="r num">{pctOf(t.skip, t.shown)}</td>
													</tr>
												{/each}
											</tbody>
										</table>
									</div>
								{:else}
									{@render none()}
								{/if}
							</article>
						{/if}
					</div>
				</section>
				{/if}

				{#if tab === 'reliability'}
				<section class="sec tabpane" id="sec-reliability" in:fly={{ y: 8, duration: ms(220), easing: cubicOut }} aria-labelledby="sec-reliability-h">
					<h2 class="sect" id="sec-reliability-h" tabindex="-1">Reliability</h2>
					<div class="grid">
						<article class="card c">
							{@render ch('Sync health', null)}
							<div class="stats">
								{@render stat('Success rate', ratio(ins.sync.rate))}
								{@render stat('Finished', fig(ins.sync.ok))}
								{@render stat('Failed', fig(ins.sync.failed))}
							</div>
							<div class="twrap">
								<table>
									<thead><tr><th>Took</th><th class="r">Account</th><th class="r">Background</th></tr></thead>
									<tbody>
										{#each SYNC as b (b)}
											<tr>
												<td class="num">{bucketLabel(b)}</td>
												<td class="r num">{fig(ins.sync.ms.find((r) => r.key === 'account')?.buckets[b] ?? 0)}</td>
												<td class="r num">{fig(ins.sync.ms.find((r) => r.key === 'background')?.buckets[b] ?? 0)}</td>
											</tr>
										{/each}
									</tbody>
								</table>
							</div>
						</article>

						<article class="card c">
							{@render ch('Sync failures', 'Plano time', 'syncCodes', ins.sync.codes.length)}
							<div class="hours" role="img" aria-label="Sync failures by hour of day. The same failures by error are in the table below.">
								{#each ins.sync.hours as n, h (h)}
									<i title="{hh(h)}: {n}" style:height="{(n / hourTop) * 100}%"></i>
								{/each}
							</div>
							<div class="hlabels faint" aria-hidden="true"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>
							{#if ins.sync.codes.length}
								{@render kv(ins.sync.codes.slice(0, PREVIEW), 'Where, error', 'Count', String, true)}
							{/if}
						</article>

						<article class="card c">
							{@render ch('Background sync', null)}
							<div class="stats">
								{@render stat('Cron runs', fig(ins.cron.runs))}
								{@render stat('Skyward down, minutes', fig(ins.cron.outageMinutes))}
								{@render stat('Students hit by it', fig(ins.cron.outageUsers))}
								{@render stat('Alerts delivered', fig(ins.push.delivered))}
							</div>
							<h4>New grades found in one sync</h4>
							{@render bars(ins.cron.grades)}
						</article>

						<article class="card c">
							{@render ch('Sign-up Skyward check', null, 'loginCodes', ins.loginTiming.codes.length)}
							{@render bars(ins.loginTiming.ms)}
							{#if ins.loginTiming.codes.length}
								<div class="after">{@render kv(ins.loginTiming.codes.slice(0, PREVIEW), 'Failed with', 'Count', String, true)}</div>
							{/if}
						</article>

						<article class="card c">
							{@render ch('Sign-in failures', null, 'fails', fails.length)}
							{#if fails.length}
								{@render kv(fails.slice(0, PREVIEW), 'Route, kind, step, status', 'Count', String, true)}
							{:else}
								{@render none()}
							{/if}
						</article>

						<article class="card c">
							{@render ch('Browser errors', null, 'errors', ins.clientErrors.length)}
							{#if ins.clientErrors.length}
								{@render kv(ins.clientErrors.slice(0, PREVIEW), 'Page', 'Errors', String)}
							{:else}
								{@render none()}
							{/if}
						</article>

						<article class="card c span">
							{@render ch('Slow requests', null, 'slow', ins.slow.length)}
							{#if ins.slow.length}
								{@render buckets(ins.slow.slice(0, PREVIEW), SLOW, 'Route', String, true)}
							{:else}
								{@render none()}
							{/if}
						</article>

						<article class="card c span">
							{@render ch('New grades by weekday and hour', 'Plano time')}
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
						</article>
					</div>
				</section>
				{/if}


				{#if tab === 'audience'}
				<section class="sec tabpane" id="sec-audience" in:fly={{ y: 8, duration: ms(220), easing: cubicOut }} aria-labelledby="sec-audience-h">
					<h2 class="sect" id="sec-audience-h" tabindex="-1">Audience</h2>
					<div class="grid">
						<article class="card c">
							{@render ch('Right now', 'Live')}
							<div class="stats">
								{@render stat('Visitors today', fig(report.live.today.visitor))}
								{@render stat('Visitors this month', fig(report.live.thisMonth.visitor))}
								{@render stat('Dopamine mode this month', fig(report.live.thisMonth.dopamine), `${fig(report.live.allTime.dopamine)} ever`)}
								{#if report.background}
									{@render stat('Push accounts', fig(report.background.users), `${fig(report.background.withPush)} with phone alerts on`)}
								{/if}
							</div>
						</article>

						<article class="card c">
							{@render ch('Devices', null)}
							<div class="stats">
								{@render stat('Installed app', share(ins.active.display, 'pwa'))}
								{@render stat('On a phone', share(ins.active.device, 'phone'))}
								{@render stat(
									'Opened on mobile this month',
									fig(report.live.thisMonth.mobile),
									report.live.thisMonth.student > 0 ? `${pctOf(report.live.thisMonth.mobile, report.live.thisMonth.student)} of students` : null
								)}
							</div>
						</article>

						<article class="card c">
							{@render ch('Schools', null, 'schools', report.schools.length)}
							{#if report.schools.length}
								{@render schoolTable(report.schools.slice(0, PREVIEW))}
							{:else}
								{@render none()}
							{/if}
						</article>

						<article class="card c">
							{@render ch('Grade levels', 'Latest week')}
							{#if ins.gradeLevels.length}
								<div class="twrap">
									<table>
										<thead><tr><th>Grade</th><th class="r">Students</th></tr></thead>
										<tbody>
											{#each ins.gradeLevels as g (g.level)}
												<tr><td>{g.level}</td><td class="r num">{fig(g.n)}</td></tr>
											{/each}
										</tbody>
									</table>
								</div>
							{:else}
								{@render none()}
							{/if}
						</article>

						<article class="card c">
							{@render ch('Why people deleted their account', null)}
							{#if leaves.length}
								{@render kv(leaves, 'Reason', 'Accounts', (k) => LEAVE_NAMES[k] ?? k)}
							{:else}
								{@render none()}
							{/if}
						</article>

						<article class="card c">
							{@render ch('Do Not Track', null)}
							{#if signals.length}
								{@render kv(signals, 'Browser sends', 'App opens', (k) => SIGNAL_NAMES[k] ?? k)}
							{:else}
								{@render none()}
							{/if}
						</article>

						<article class="card c">
							{@render ch('Themes', 'Now', 'themes', themes.length)}
							{#if themes.length}
								{@render themeTable(themes.slice(0, PREVIEW))}
							{:else}
								{@render none()}
							{/if}
						</article>

						<article class="card c">
							{@render ch('Alerts', null)}
							<div class="twrap">
								<table>
									<thead><tr><th>Permission answer</th><th class="r">Count</th></tr></thead>
									<tbody>
										{#each PERMS as [k, lab] (k)}
											<tr><td>{lab}</td><td class="r num">{ins.push.perm[k] ?? 0}</td></tr>
										{/each}
									</tbody>
								</table>
							</div>
							<h4>New grade to alert tapped</h4>
							{@render bars(ins.push.opens)}
						</article>
					</div>
				</section>
				{/if}
			</div>
		{:else if loading}
			<div class="kpis" role="status" aria-label="Loading usage">
				{#each [0, 1, 2, 3, 4, 5] as i (i)}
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
		{#if full && report && ins}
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
										<td>{dayLabel(d.day)}{#if d.day === report.live.day} <span class="faint">(so far)</span>{/if}</td>
										<td class="r num">{d.students}</td>
										<td class="r num">{d.visitors}</td>
										<td class="r num">{d.pageviews}</td>
										<td class="r num">{d.signups}</td>
										<td class="r num">{d.signins}</td>
										<td class="r num">{d.opens}</td>
										<td class="r num">{d.syncAccount}</td>
										<td class="r num">{d.syncBackground}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					{:else if full === 'months'}
						{@render monthTable(months)}
					{:else if full === 'pages'}
						{@render kv(pages, 'Page', 'Views', pageName)}
					{:else if full === 'features'}
						{@render kv(features, 'Feature', 'Uses', featureName)}
						<p class="faint note">Counted once per page view, not once per keystroke.</p>
					{:else if full === 'themes'}
						{@render themeTable(themes)}
					{:else if full === 'schools'}
						{@render schoolTable(report.schools)}
					{:else if full === 'fails'}
						{@render kv(fails, 'Route, kind, step, status', 'Count', String, true)}
					{:else if full === 'errors'}
						{@render kv(ins.clientErrors, 'Page', 'Errors', String)}
					{:else if full === 'slow'}
						{@render buckets(ins.slow, SLOW, 'Route', String, true)}
					{:else if full === 'dwell'}
						{@render buckets(ins.dwell, DWELL, 'Tab', pageName)}
					{:else if full === 'syncCodes'}
						{@render kv(ins.sync.codes, 'Where, error', 'Count', String, true)}
					{:else if full === 'loginCodes'}
						{@render kv(ins.loginTiming.codes, 'Failed with', 'Count', String, true)}
					{:else}
						{@render kv(ins.courseOpens, 'Opened', 'Count', courseFrom)}
					{/if}
				</div>
			</Sheet>
		{/if}
	</div>
{/if}

<style>
	.hctl { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
	.page {
		display: flex;
		flex-direction: column;
		gap: 12px;
		flex: 1;
		min-height: 0;
	}
	.head {
		display: flex;
		justify-content: space-between;
		align-items: center;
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
	.fade.on { opacity: 1; }
	.fade.top {
		top: 0;
		background: linear-gradient(to bottom, var(--bg), transparent);
	}
	.fade.bottom {
		bottom: 0;
		background: linear-gradient(to top, var(--bg), transparent);
	}
	.seg { display: flex; gap: 6px; }
	.cmeta { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; justify-content: flex-end; }
	.seg.mini .btn { padding: 6px 12px; font-size: var(--fs-sm); }

	.chips {
		display: flex;
		gap: 6px;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.chip {
		flex: none;
		padding: 6px 12px;
		border: 1px solid var(--border);
		border-radius: 999px;
		background: var(--surface);
		color: var(--text-2);
		font: inherit;
		font-size: var(--fs-sm);
		cursor: pointer;
		transition: color 0.2s ease, background-color 0.2s ease;
	}
	.chip:hover { color: var(--text); background: var(--surface-2); }
	.chip[aria-selected='true'] { color: var(--text); background: var(--surface-2); border-color: var(--text-3); }
	.tabpane { display: flex; flex-direction: column; gap: 12px; }
	/* the selected tab already names the section */
	.tabpane > .sect { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
	.chip:focus-visible { outline: 2px solid var(--text-3); outline-offset: 2px; }

	.body {
		display: flex;
		flex-direction: column;
		gap: 16px;
		transition: opacity 0.2s ease;
	}
	.body.stale { opacity: 0.55; }

	.kpis {
		display: grid;
		grid-template-columns: repeat(6, 1fr);
		gap: 12px;
	}
	.kpis .card {
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
	}
	.kpis i.line { display: block; height: 12px; }
	.kpis i.line.small { width: 90px; }
	.kpis i.line.med { width: 60px; height: 26px; }
	.label { font-size: var(--fs-sm); color: var(--text-2); }
	.value {
		font-weight: 600;
		font-variant-numeric: proportional-nums lining-nums;
		font-size: var(--fs-xl);
		line-height: 1.1;
		letter-spacing: var(--ls-xl);
	}
	.note { font-size: var(--fs-sm); }
	.spark { display: block; width: 100%; height: 18px; overflow: visible; }
	.spark polyline {
		fill: none;
		stroke: var(--text-3);
		stroke-width: 1.5;
		stroke-linejoin: round;
		vector-effect: non-scaling-stroke;
	}

	.ch {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 12px;
		margin-bottom: 12px;
	}
	.ct { margin: 0; font-size: var(--fs-md); }
	.meta { font-size: var(--fs-sm); white-space: nowrap; }
	.sec { display: flex; flex-direction: column; gap: 10px; scroll-margin-top: 4px; }
	.sect { margin: 8px 0 0; font-size: var(--fs-lg); }
	.sect:focus { outline: none; }
	h4 { margin: 14px 0 8px; font-size: var(--fs-sm); color: var(--text-2); font-weight: 500; }
	.empty { margin: 0; font-size: var(--fs-sm); }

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
		font-size: var(--fs-sm);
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
	/* no max-width, flex:1 1 0 splits the row evenly for 7 bars or all of them */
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
	.slot.today i { background: var(--text); }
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
		border-radius: var(--radius-sm);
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
	:global(:root[data-motion='reduce']) .chip { transition: none; }

	/* columns, not a grid, so a short card packs under the one above instead of leaving a row-height gap beside a tall one */
	.grid { columns: 3 340px; column-gap: 12px; }
	.grid > :global(*) { break-inside: avoid; margin: 0 0 12px; }
	.c { min-width: 0; display: block; }
	.c.span { column-span: all; }
	.c td { padding: 7px 10px; }
	.mono { font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
	.stats {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
		gap: 12px;
		margin-bottom: 12px;
	}
	.stats.after { margin: 12px 0 0; }
	.after { margin-top: 12px; }
	.st { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
	.st strong { font-size: var(--fs-lg); }
	.twrap { overflow-x: auto; }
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
	.hlabels { display: flex; justify-content: space-between; font-size: var(--fs-sm); margin: 4px 0 12px; }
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
	.hday { font-size: var(--fs-sm); }
	.heatx { margin: 4px 0 0 38px; }
	.all {
		padding: 2px 4px;
		border: 0;
		background: none;
		color: var(--text-2);
		font: inherit;
		font-size: var(--fs-sm);
		white-space: nowrap;
		text-decoration: underline;
		cursor: pointer;
	}
	.all:hover { color: var(--text); }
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
	.phead h2 { margin: 0; }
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
	.close:hover { color: var(--text); }
	.scroll {
		min-height: 0;
		overflow: auto;
	}
	.scroll table.wide { min-width: 720px; }
	.scroll .twrap { overflow: visible; }
	.scroll .note { margin: 10px 0 0; }
	/* header stays put while a long table scrolls under it, so the columns stay labelled */
	.scroll th {
		position: sticky;
		top: 0;
		padding-top: 8px;
		background: var(--surface);
	}

	@media (max-width: 1100px) {
		.kpis { grid-template-columns: repeat(3, 1fr); }
	}
	@media (max-width: 760px) {
		.seg .btn, .seg.mini .btn { min-height: 44px; }
		.chip { min-height: 36px; }
		.kpis { grid-template-columns: repeat(2, 1fr); }
		.grid { columns: 1; }
		.close { display: none; }
	}

	.mobile-only { display: none; }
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
		align-items: center;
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
		.mobile-only { display: flex; }
	}
</style>
