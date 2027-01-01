<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import {
		ATTENDANCE_EXEMPTION_CONFIG,
		DEFAULT_DISTRICT,
		classAttendanceSummaries,
		codeMeaning,
		countsAgainstExemption,
		excusalOf,
		inMiddleSchool,
		schoolYearOf,
		type AttendanceMark
	} from '@skylight/core';
	import Icon from '$lib/components/Icon.svelte';
	import InfoTip from '$lib/components/InfoTip.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { takeAttendanceAim } from '$lib/attendanceTarget';
	import { layer } from '$lib/layers';
	import { ms, reducedMotion } from '$lib/motion';
	import { isPeek } from '$lib/peek';
	import { scrollCues } from '$lib/scrollCues.svelte';
	import { app } from '$lib/state.svelte';
	import { classIn, fmtDate, isoToday, prettyCourse } from '$lib/derive';

	const att = $derived(app.snapshot?.attendance ?? null);

	// by date, since a period can hold a different class each semester
	function classFor(date: string, period: string): string | null {
		const c = app.snapshot ? classIn(app.snapshot, period, date) : null;
		return c ? prettyCourse(c.name) : null;
	}

	const meaning = (code: string) => codeMeaning(code, att?.legend ?? null, DEFAULT_DISTRICT);
	const reason = (code: string | null) => (code ? (codeMeaning(code, att?.legend ?? null, DEFAULT_DISTRICT) ?? code) : null);
	const fmt = (n: number | null) => (n == null ? '–' : String(n));
	const fmtShort = (iso: string): string => iso.slice(5).split('-').map(Number).join('/');
	const middle = $derived(
		inMiddleSchool(app.snapshot?.academicHistory, schoolYearOf(isoToday()), app.snapshot?.gradeLevel)
	);
	const byClass = $derived(middle ? 'Class-by-class' : 'Exam exemption');
	const LIMIT = ATTENDANCE_EXEMPTION_CONFIG.absenceThreshold;
	const EXCLUDED = [...ATTENDANCE_EXEMPTION_CONFIG.excludedTypes].join(', ');
	function tagOf(m: AttendanceMark): { txt: string; bad: boolean } | null {
		const kind = excusalOf(m, att!.legend);
		if (kind === 'unexcused') return { txt: 'Unexcused', bad: true };
		if (kind === 'excused') return { txt: 'Excused', bad: false };
		return m.reason ? { txt: reason(m.reason)!, bad: false } : null;
	}

	const codes = $derived.by(() => {
		const out = new Map<string, string>();
		for (const d of att?.days ?? [])
			for (const m of d.marks)
				for (const c of [m.type, m.reason]) {
					if (!c || out.has(c)) continue;
					const lab = meaning(c);
					if (lab) out.set(c, lab);
				}
		return [...out].sort(([a], [b]) => a.localeCompare(b));
	});

	// every class is listed, only ap/math/english get a status since only those have the exemption
	// sorted by period so the table reads like a schedule
	const classRows = $derived(
		att
			? classAttendanceSummaries(att, app.snapshot?.courses ?? [], { ...ATTENDANCE_EXEMPTION_CONFIG, covered: () => true }, schoolYearOf(isoToday()))
					.map((r) => ({ ...r, covered: !middle && ATTENDANCE_EXEMPTION_CONFIG.covered(r.course) }))
					.sort((a, b) => Number(a.periods[0] ?? 0) - Number(b.periods[0] ?? 0))
			: []
	);

	const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
	const byDay = $derived.by(() => {
		const n = [0, 0, 0, 0, 0];
		for (const d of att?.days ?? []) {
			const i = new Date(`${d.date}T00:00:00Z`).getUTCDay() - 1;
			if (i >= 0 && i < 5) n[i]! += d.marks.length;
		}
		return n;
	});
	const dayMax = $derived(Math.max(1, ...byDay));

	// one highlight glides between class rows, same as the dashboard's course list
	let ctab = $state<HTMLDivElement | null>(null);
	let hi = $state({ top: 0, height: 0, on: false, snap: false, end: false, n: 0 });
	function placeHi(e: Event) {
		if (e instanceof PointerEvent && e.pointerType === 'touch') return;
		const row = e.target instanceof Element ? e.target.closest<HTMLElement>('tbody tr') : null;
		if (!row || !ctab?.contains(row)) return;
		const box = ctab.getBoundingClientRect();
		const r = row.getBoundingClientRect();
		hi.top = r.top - box.top + ctab.scrollTop;
		hi.height = r.height;
		hi.end = row === [...ctab.querySelectorAll('tbody tr')].at(-1);
		if (hi.on) return;
		hi.n++;
		// coming in from hidden it lands with no glide
		hi.snap = true;
		hi.on = true;
		void tick().then(() => (hi.snap = false));
	}
	const dropHi = () => (hi.on = false);

	// only the first few rows show, the rest fades and "View all" opens a popup, counted in marks not days since a few full days is already long
	const PREVIEW_ROWS = 8;
	const previewDays = $derived.by(() => {
		if (!att) return [];
		const out: typeof att.days = [];
		let rows = 0;
		for (const d of att.days) {
			if (out.length && rows + d.marks.length > PREVIEW_ROWS) break;
			out.push(d);
			rows += d.marks.length;
		}
		return out;
	});
	const cutOff = $derived(att ? previewDays.length < att.days.length : false);

	// desktop renders every day and the column height cuts it, so hidden rows are measured not counted
	let elist = $state<HTMLDivElement | null>(null);
	let clipped = $state(false);
	function measure() {
		if (elist) clipped = elist.scrollHeight > elist.clientHeight + 1;
	}
	$effect(() => {
		if (!elist) return;
		void att;
		const ro = new ResizeObserver(measure);
		ro.observe(elist);
		if (elist.firstElementChild) ro.observe(elist.firstElementChild);
		measure();
		return () => ro.disconnect();
	});

	// one popup for both views: `cls` null means every entry, a name means just that class
	let allOpen = $state(false);
	let cls = $state<string | null>(null);
	let panel = $state<HTMLDivElement | null>(null);
	let opener: HTMLElement | null = null;
	let scroller = $state<HTMLDivElement | null>(null);
	const cues = scrollCues(() => scroller);
	function show(from: HTMLElement | null, name: string | null) {
		opener = from;
		cls = name;
		allOpen = true;
		void tick().then(() => panel?.focus());
	}
	function openAll(e: MouseEvent) {
		show(e.currentTarget as HTMLElement, null);
	}
	function openClass(e: MouseEvent, name: string) {
		show(e.currentTarget as HTMLElement, name);
	}
	// whole row is clickable, the button inside is what keyboard and focus return use
	function openRow(e: MouseEvent, name: string) {
		show((e.currentTarget as HTMLElement).querySelector('button'), name);
	}
	function closeAll() {
		allOpen = false;
		clearPulse();
		opener?.focus();
		opener = null;
	}
	$effect(() => {
		if (allOpen) return layer(closeAll);
	});

	// days trimmed to this class's marks, newest first
	const shownDays = $derived.by(() => {
		if (!att) return [];
		if (cls === null) return att.days;
		return att.days
			.map((d) => ({ ...d, marks: d.marks.filter((m) => classFor(d.date, m.period) === cls) }))
			.filter((d) => d.marks.length > 0);
	});
	const shownCount = $derived(shownDays.reduce((n, d) => n + d.marks.length, 0));

	// height of .cutwrap.cut::after
	const FADE_PX = 110;
	const PULSE_MS = 1400;
	const SETTLE_MS = 350;
	let pageEl = $state<HTMLDivElement | null>(null);
	let pulse = $state<ReadonlySet<string> | null>(null);
	let scrollT: ReturnType<typeof setTimeout> | undefined;
	let pulseT: ReturnType<typeof setTimeout> | undefined;
	let aim = isPeek() ? null : takeAttendanceAim();
	const isPulsing = (id: string): boolean => !!pulse?.has(id);
	function clearPulse() {
		clearTimeout(pulseT);
		pulse = null;
	}
	const rowsIn = (root: HTMLElement | null, ids: ReadonlySet<string>): HTMLElement[] =>
		[...(root?.querySelectorAll<HTMLElement>('[data-day-id]') ?? [])].filter(
			(el) => el.offsetParent && ids.has(el.dataset.dayId!)
		);
	function readable(el: HTMLElement): boolean {
		const wrap = el.closest<HTMLElement>('.cutwrap');
		if (!wrap) return true;
		const fade = wrap.classList.contains('cut') ? FADE_PX : 0;
		return el.getBoundingClientRect().bottom <= wrap.getBoundingClientRect().bottom - fade;
	}
	function center(el: HTMLElement, inPopup: boolean) {
		const behavior = reducedMotion() ? 'auto' : 'smooth';
		if (inPopup) return el.scrollIntoView({ behavior, block: 'center' });
		// the cut wraps clip, scrollIntoView would slide their rows out from under the page
		const r = el.getBoundingClientRect();
		window.scrollTo({ top: scrollY + r.top - (innerHeight - r.height) / 2, behavior });
	}
	async function arrive(ids: readonly string[]) {
		// phone lists only render marks, so a bare day has no row there
		const phone = matchMedia('(max-width: 760px)').matches;
		const days = att?.days.filter((d) => ids.includes(d.id) && (d.marks.length > 0 || !phone));
		if (!days?.length) return;
		const want = new Set(days.map((d) => d.id));
		await tick();
		measure();
		await tick();
		const rows = rowsIn(pageEl, want);
		const inPopup = new Set(rows.map((el) => el.dataset.dayId)).size < want.size || !rows.every(readable);
		if (inPopup) {
			const btn = [...document.querySelectorAll<HTMLElement>('button.all')].find((el) => el.offsetParent);
			show(btn ?? null, null);
			await tick();
		}
		// td animations set on the mount frame never start, so wait for a painted one
		await new Promise(requestAnimationFrame);
		await new Promise(requestAnimationFrame);
		pulse = want;
		scrollT = setTimeout(() => {
			const el = rowsIn(inPopup ? panel : pageEl, want)[0];
			if (el) center(el, inPopup);
		}, ms(SETTLE_MS));
		const dur = ms(PULSE_MS);
		if (dur) pulseT = setTimeout(clearPulse, dur);
	}
	$effect(() => {
		if (!aim || !att) return;
		const ids = aim;
		aim = null;
		void arrive(ids);
	});
	onDestroy(() => {
		clearTimeout(scrollT);
		clearTimeout(pulseT);
	});

	const tiles = $derived(
		att
			? [
					{ label: 'Days absent', value: att.totals.daysAbsent, bad: false },
					{ label: 'Days excused', value: att.totals.daysExcused, bad: false },
					{ label: 'Days unexcused', value: att.totals.daysUnexcused, bad: !!att.totals.daysUnexcused },
					{ label: 'Tardies', value: att.totals.tardies, bad: false }
				]
			: []
	);
</script>

<svelte:head><title>Attendance · Skylight</title></svelte:head>

<!-- same table inline (first few days) and in the popup (all) -->
{#snippet entriesTable(days: NonNullable<typeof att>['days'], link = false, noClass = false)}
	<table>
		<thead><tr><th>Date</th><th>Period</th>{#if !noClass}<th class="cls">Class</th>{/if}<th>Code</th></tr></thead>
		<tbody class="cascade">
			{#each days as d (d.id)}
				{#each d.marks as m, i (m.period)}
					{@const cn = classFor(d.date, m.period)}
					{@const tag = tagOf(m)}
					<tr class:first={i === 0} class:pulsing={isPulsing(d.id)} data-day-id={d.id}>
						<td data-label="Date"
							>{#if i === 0}{fmtDate(d.date)} <span class="faint">{d.weekday}</span>{/if}</td
						>
						<td class="num" data-label="Period">{m.period}</td>
						{#if !noClass}
							<td class="muted cls" data-label="Class"
								>{#if link && cn}<button class="cname" type="button" onclick={(e) => openClass(e, cn)}
										>{cn}</button
									>{:else}{cn ?? '–'}{/if}</td
							>
						{/if}
						<td data-label="Code">
							<div class="entry">
								<span class="code">{m.type}</span>
								<span class="muted"
									>{meaning(m.type) ?? ''}{#if tag}<span class="faint" class:badtxt={tag.bad}>
											· {tag.txt}</span
										>{/if}{#if !middle && !countsAgainstExemption(m, undefined, att?.legend)}<span class="faint"> · not counted</span>{/if}</span
								>
							</div>
						</td>
					</tr>
				{:else}
						<tr class="first" class:pulsing={isPulsing(d.id)} data-day-id={d.id}
						><td data-label="Date">{fmtDate(d.date)} <span class="faint">{d.weekday}</span></td
						><td colspan={noClass ? 2 : 3} class="muted" data-label="Status">Recorded</td></tr
					>
				{/each}
			{/each}
		</tbody>
	</table>
{/snippet}

<!-- phone row, a button inline and plain in the popup -->
{#snippet mrow(d: NonNullable<typeof att>['days'][number], m: NonNullable<typeof att>['days'][number]['marks'][number], link: boolean, noClass = false)}
	{@const tag = tagOf(m)}
	{@const cn = classFor(d.date, m.period)}
	{@const off = !middle && !countsAgainstExemption(m, undefined, att?.legend)}
	{@const lab = meaning(m.type) ?? m.type}
	{#snippet body()}
		<time class="mdate" datetime={d.date} title={fmtDate(d.date)}>{fmtShort(d.date)}<span class="faint">{d.weekday}</span></time>
		<span class="mname">
			<span class="mline"
				>{lab}{#if tag && !lab.toLowerCase().includes(tag.txt.toLowerCase())}<span class="mtag" class:bad={tag.bad}> · {tag.txt}</span>{/if}</span
			>
			<span class="mline muted msub">Period {m.period}{noClass ? '' : ` · ${cn ?? '–'}`}{off ? ' · not counted' : ''}</span>
		</span>
		<span class="code" class:bad={tag?.bad}>{m.type}</span>
	{/snippet}
	{#if link && cn}
		<button class="mrow erow" class:pulsing={isPulsing(d.id)} data-day-id={d.id} type="button" onclick={(e) => openClass(e, cn)}>
			{@render body()}
		</button>
	{:else}
		<div class="mrow erow" class:pulsing={isPulsing(d.id)} data-day-id={d.id}>
			{@render body()}
		</div>
	{/if}
{/snippet}

<div class="page" bind:this={pageEl}>
<div class="htitle">
	<!-- phone-only: attendance isn't on the bottom nav, so it needs its own way back -->
	<a href="/app" class="back" aria-label="Back to home"><Icon name="back" size={18} /></a>
	<h1>Attendance</h1>
</div>

{#if !att}
	<div class="card failcard">
		<p class="muted">Attendance couldn't be read from Skyward on the last sync.</p>
		<button class="btn" type="button" disabled={app.syncing} onclick={() => void app.beginSync().catch(() => {})}
			>{app.syncing ? 'Syncing' : 'Sync again'}</button
		>
	</div>
{:else}
	{#if !Object.values(att.totals).some((v) => v != null)}
		<p class="faint small">
			Skyward isn't showing year-to-date totals right now, so here are the entries themselves.
		</p>
	{:else}
		<div class="tiles stagger">
			{#each tiles as t (t.label)}
				<div class="card tile">
					<strong class="num" style:color={t.bad ? 'var(--bad)' : undefined}>{fmt(t.value)}</strong><span>{t.label}</span>
				</div>
			{/each}
		</div>
	{/if}

	<div class="desktop-only dpage">

		<div class="cols" class:solo={classRows.length === 0}>
		<div class="card entries">
			<div class="ehead">
				<h2>Entries</h2>
				{#if clipped}
					<button class="btn rowbtn" type="button" onclick={openAll}
						>View all<Icon name="arrow" size={13} /></button
					>
				{/if}
			</div>
			{#if att.days.length === 0}
				<p class="muted">Nothing recorded. Perfect attendance so far.</p>
			{:else}
				<div class="cutwrap prev" class:cut={clipped} bind:this={elist}>
					{@render entriesTable(att.days, true)}
				</div>
				{#if clipped}
					<button class="btn all" type="button" onclick={openAll}
						>View all {att.days.length} days<Icon name="arrow" size={13} /></button
					>
				{/if}
			{/if}
		</div>

		{#if classRows.length > 0}
			<div class="card class-card">
				<div class="chead">
					<h2>{byClass}</h2>
					{#if !middle}<InfoTip label="About the exam exemption">
						<p>Only AP, math and English classes have an exam exemption. Up to {LIMIT} periods absent in one of them this school year keeps you eligible. {EXCLUDED} marks don't count.</p>
						<p>Unofficial. Skylight isn't affiliated with Skyward or Plano ISD, and your school decides who is exempt.</p>
					</InfoTip>{/if}
				</div>
				<!-- svelte-ignore a11y_no_static_element_interactions -->
				<div class="cscroll" bind:this={ctab} onpointerover={placeHi} onpointerleave={dropHi} onfocusin={placeHi} onfocusout={dropHi}>
				<div class="rowhi" class:on={hi.on} class:snap={hi.snap} class:end={hi.end} style:transform="translateY({hi.top}px)" style:height="{hi.height}px" aria-hidden="true">{#key hi.n}<i class="bar"></i>{/key}</div>
				<table>
					<thead
						><tr
							><th class="pcol" aria-label="Period"></th><th>Class</th><th class="num">Periods absent</th><th class="num">Tardies</th
							>{#if !middle}<th class="c"></th>{/if}</tr
						></thead
					>
					<tbody>
						{#each classRows as r (r.course)}
							<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -- the button in the first cell is the keyboard path -->
							<tr class="go" onclick={(e) => openRow(e, prettyCourse(r.course))}>
								<td class="pcol" data-label="Period"><span class="per">{r.periods.join('/')}</span></td>
								<td data-label="Class"
									><button class="cname" type="button">{prettyCourse(r.course)}</button></td
								>
								<td class="num" data-label="Periods absent">{r.absences}{#if r.covered}<span class="faint of">/{LIMIT}</span>{/if}</td>
								<td class="num muted" data-label="Tardies">{r.tardies}</td>
								{#if !middle}<td class="c" data-label="Status"
									>{#if r.covered}<span class="status" class:ok={r.exempt} class:bad={!r.exempt}
										>{r.exempt ? 'Eligible' : 'Over the limit'}</span
									>{:else}<span class="status faint">No exemption</span>{/if}</td
								>{/if}
							</tr>
						{/each}
					</tbody>
				</table>
				</div>
				{#if att.days.length > 0}
					<div class="wk">
						<h3>By weekday</h3>
						<div class="wbars">
							{#each WEEKDAYS as wd, i (wd)}
								<div class="wbar" aria-label="{wd}: {byDay[i]} periods">
									<span class="wn num">{byDay[i]}</span>
									<i style:height="{((byDay[i] ?? 0) / dayMax) * 100}%"></i>
									<span class="wd">{wd}</span>
								</div>
							{/each}
						</div>
					</div>
				{/if}
			</div>
		{/if}
		</div>
	</div>

	<!-- phone-only: card lists, no column headers to cram in -->
	<div class="mobile-only mpage">
		{#if classRows.length > 0}
			<section class="msec">
				<div class="chead m">
					<h2 class="msect">{byClass}</h2>
					{#if !middle}<InfoTip label="About the exam exemption">
						<p>Only AP, math and English classes have an exam exemption. Up to {LIMIT} periods absent in one of them this school year keeps you eligible. {EXCLUDED} marks don't count.</p>
						<p>Unofficial. Skylight isn't affiliated with Skyward or Plano ISD, and your school decides who is exempt.</p>
					</InfoTip>{/if}
				</div>
				<div class="card mcard mlist">
					{#each classRows as r (r.course)}
						<button class="mrow" type="button" onclick={(e) => openClass(e, prettyCourse(r.course))}>
							<span class="mname">
								<span class="mline mtitle">{prettyCourse(r.course)}</span>
								<span class="mline muted msub"
									>Period {r.periods.join('/')} · {r.absences}{r.covered ? `/${LIMIT}` : ''} absent · {r.tardies}
									{r.tardies === 1 ? 'tardy' : 'tardies'}</span
								>
							</span>
							{#if r.covered}<span class="mchip" class:ok={r.exempt} class:bad={!r.exempt}>{r.exempt ? 'Eligible' : 'Over the limit'}</span>{/if}
						</button>
					{/each}
				</div>
			</section>
		{/if}

		<section class="msec">
			<h2 class="msect">Recent entries</h2>
			<div class="card mcard">
				<div class="mlist cutwrap" class:cut={cutOff}>
					{#if att.days.length === 0}
						<p class="muted mempty">Nothing recorded. Perfect attendance so far.</p>
					{/if}
					{#each previewDays as d (d.id)}
						{#each d.marks as m (m.period)}
							{@render mrow(d, m, true)}
						{/each}
					{/each}
				</div>
				{#if cutOff}
					<button class="btn all" type="button" onclick={openAll}
						>View all {att.days.length} days<Icon name="arrow" size={13} /></button
					>
				{/if}
			</div>
		</section>

		{#if codes.length > 0}
			<details class="card codes">
				<summary>What do the codes mean?<Icon name="arrow" size={13} /></summary>
				<dl>
					{#each codes as [c, lab] (c)}
						<div><dt class="code">{c}</dt><dd class="muted">{lab}</dd></div>
					{/each}
				</dl>
				{#if !middle}<p class="faint">Entries marked not counted don't count toward the exam exemption.</p>{/if}
			</details>
		{/if}
	</div>
{/if}
</div>

{#if allOpen && att}
	<Sheet bind:panel onclose={closeAll} labelledby="entries-popup-title" width="1000px" maxh="min(85vh, 760px)" pad="18px 20px" phonePad="4px 16px calc(16px + env(safe-area-inset-bottom, 0px))">
		<div class="phead">
			<h2 id="entries-popup-title">
				<span class="ptitle">{cls ?? 'All entries'}</span>
				<span class="faint count">{shownCount} {shownCount === 1 ? 'entry' : 'entries'}</span>
			</h2>
			<button class="close" type="button" onclick={closeAll} aria-label="Close"
				><Icon name="x" size={18} /></button
			>
		</div>
		<div class="scroll entries" class:fdt={cues.past} class:fdb={cues.more} bind:this={scroller}>
			{#if shownDays.length === 0}
				<p class="muted mempty">No attendance entries for this class.</p>
			{:else}
				<div class="desktop-only">{@render entriesTable(shownDays, false, cls !== null)}</div>
				<div class="mobile-only mlist">
					{#each shownDays as d (d.id)}
						{#each d.marks as m (m.period)}
							{@render mrow(d, m, false, cls !== null)}
						{/each}
					{/each}
				</div>
			{/if}
		</div>
	</Sheet>
{/if}

<style>
	.tiles {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 12px;
		margin-bottom: 12px;
	}
	.tile {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 4px;
		min-height: 84px;
		padding-block: 12px;
	}
	.tile strong {
		font-size: var(--fs-xl);
		font-weight: 600;
	}
	.tile span {
		color: var(--text-2);
		font-size: var(--fs-sm);
	}
	/* fixed width, not min-width, so codes like "TU" vs "ADN" don't shift the reason text after them */
	.entry {
		display: flex;
		align-items: baseline;
		gap: 10px;
	}
	.code {
		flex: none;
		width: 48px;
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	tr:not(.first) td {
		border-top-color: transparent;
	}
	h2 {
		margin-bottom: 10px;
	}
	.cols {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 12px;
	}
	.cols.solo {
		grid-template-columns: 1fr;
	}
	/* exemption by class on the left, entries on the right */
	.class-card {
		order: -1;
		display: flex;
		flex-direction: column;
	}
	.cscroll {
		position: relative;
		flex: 0 1 auto;
		overflow-y: auto;
		min-height: 0;
	}
	.cscroll table { position: relative; z-index: 1; }
	.cscroll tbody tr { height: 52px; }
	.rowhi { position: absolute; left: 0; right: 0; top: 0; z-index: 0; border-radius: var(--radius-md); background: var(--surface-2); box-shadow: 0 8px 20px rgb(0 0 0 / 0.14); opacity: 0; pointer-events: none; transition: transform 0.35s cubic-bezier(0.3, 1.25, 0.5, 1), height 0.35s cubic-bezier(0.3, 1.25, 0.5, 1), opacity 0.18s ease; }
	.rowhi.on { opacity: 1; }
	/* the spring overshoots, past the last row it briefly grows the list and flashes a scrollbar */
	.rowhi.end { transition-timing-function: cubic-bezier(0.2, 0.8, 0.3, 1), cubic-bezier(0.2, 0.8, 0.3, 1), ease; }
	.rowhi.snap { transition: opacity 0.18s ease; }
	.rowhi .bar { position: absolute; left: 1px; top: 6px; bottom: 6px; width: 3px; border-radius: 3px; background: var(--accent); animation: baropen 0.25s cubic-bezier(0.3, 1.4, 0.5, 1) both; }
	@keyframes baropen { from { opacity: 0; transform: scaleY(0.35); } to { opacity: 1; transform: scaleY(1); } }
	:global(:root[data-motion='reduce']) .rowhi { transition: opacity 0.12s ease; }
	.wk { flex: 1 1 0; min-height: 0; overflow: hidden; display: flex; flex-direction: column; margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--border); }
	.wk h3 { margin: 0 0 10px; font-size: var(--fs-sm); font-weight: 600; color: var(--text-2); }
	.wbars { flex: 1; display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px; min-height: 0; }
	.wbar { display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 6px; min-height: 0; }
	.wbar i { display: block; width: 100%; max-width: 44px; min-height: 3px; border-radius: var(--radius-sm); background: var(--accent-fill); opacity: 0.85; }
	.wn { font-size: var(--fs-sm); font-weight: 600; }
	.wd { font-size: var(--fs-sm); color: var(--text-3); }
	/* default cell spacing left gaps in the row hover */
	/* the global cascade stops at row 9, the popup shows about 20 rows */
	.entries tbody.cascade > :nth-child(1) { animation-delay: 60ms; }
	.entries tbody.cascade > :nth-child(2) { animation-delay: 85ms; }
	.entries tbody.cascade > :nth-child(3) { animation-delay: 110ms; }
	.entries tbody.cascade > :nth-child(4) { animation-delay: 135ms; }
	.entries tbody.cascade > :nth-child(5) { animation-delay: 160ms; }
	.entries tbody.cascade > :nth-child(6) { animation-delay: 185ms; }
	.entries tbody.cascade > :nth-child(7) { animation-delay: 210ms; }
	.entries tbody.cascade > :nth-child(8) { animation-delay: 235ms; }
	.entries tbody.cascade > :nth-child(9) { animation-delay: 260ms; }
	.entries tbody.cascade > :nth-child(10) { animation-delay: 285ms; }
	.entries tbody.cascade > :nth-child(11) { animation-delay: 310ms; }
	.entries tbody.cascade > :nth-child(12) { animation-delay: 335ms; }
	.entries tbody.cascade > :nth-child(13) { animation-delay: 360ms; }
	.entries tbody.cascade > :nth-child(14) { animation-delay: 385ms; }
	.entries tbody.cascade > :nth-child(15) { animation-delay: 410ms; }
	.entries tbody.cascade > :nth-child(16) { animation-delay: 435ms; }
	.entries tbody.cascade > :nth-child(17) { animation-delay: 460ms; }
	.entries tbody.cascade > :nth-child(18) { animation-delay: 485ms; }
	.entries tbody.cascade > :nth-child(19) { animation-delay: 510ms; }
	.entries tbody.cascade > :nth-child(20) { animation-delay: 535ms; }
	.entries tbody.cascade > :nth-child(n + 21) { animation-delay: 560ms; }
	.class-card table,
	.entries table {
		border-collapse: collapse;
	}
	th.c,
	td.c {
		text-align: center;
	}
	.status {
		display: inline-block;
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.status.ok {
		color: var(--good);
	}
	.status.bad {
		color: var(--bad);
	}
	.class-card tbody tr,
	.entries tbody tr {
		transition:
			background-color 0.18s ease,
			box-shadow 0.18s ease;
	}
	.class-card tbody td,
	.entries tbody td {
		transition: color 0.18s ease;
	}
	/* accent bar on the first cell, a bare <tr> can't reliably host a positioned ::before */
	.class-card tbody td:first-child,
	.entries tbody td:first-child {
		position: relative;
	}
	.entries tbody td:first-child::before {
		content: '';
		position: absolute;
		left: 0;
		top: 4px;
		bottom: 4px;
		width: 3px;
		border-radius: 3px;
		background: var(--accent);
		opacity: 0;
		transform: scaleY(0.35);
		transform-origin: center;
		transition:
			opacity 0.2s ease,
			transform 0.25s cubic-bezier(0.3, 1.4, 0.5, 1);
	}
	.entries tbody tr:not(.pulsing):hover {
		background: var(--surface-2);
		box-shadow: var(--shadow);
	}
	.entries tbody tr:not(.pulsing):hover td:first-child::before {
		opacity: 1;
		transform: scaleY(1);
	}
	.class-card tbody tr:hover .muted,
	.entries tbody tr:hover .muted,
	.entries tbody tr:hover .faint {
		color: var(--text);
	}
	tr.pulsing td,
	.mlist .mrow.pulsing {
		animation: highlight-pulse 0.8s ease-in-out 0.55s;
	}
	tr.pulsing td:first-child {
		animation-name: highlight-pulse, highlight-edge;
	}
	@keyframes highlight-pulse {
		0%, 100% { background: transparent; }
		40% { background: color-mix(in srgb, var(--accent) 22%, transparent); }
	}
	@keyframes highlight-edge {
		0%, 100% { box-shadow: inset 0 0 0 var(--accent); }
		40% { box-shadow: inset 2px 0 0 var(--accent); }
	}
	:global(:root[data-motion='reduce']) tr.pulsing td,
	:global(:root[data-motion='reduce']) .mlist .mrow.pulsing {
		animation: none;
		background: color-mix(in srgb, var(--accent) 22%, transparent);
	}
	.mobile-only {
		display: none;
	}
	.htitle {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-bottom: 20px;
	}
	.back {
		display: none;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		margin-left: -6px;
		color: var(--text-2);
		flex: none;
	}

	/* h2 margin lives on the row so the icon centres on the text */
	.chead { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
	.chead h2 { margin: 0; }
	.chead.m { margin-bottom: 4px; }
	.pcol { width: 1%; }
	/* same chip as the grades tab, grows for a double period like 2/3 */
	.per { display: inline-grid; place-items: center; box-sizing: border-box; min-width: 28px; height: 28px; padding: 0 6px; border-radius: var(--radius-sm); background: var(--surface-2); color: var(--text-2); font-size: var(--fs-sm); font-weight: 650; font-variant-numeric: tabular-nums; }
	.of { font-size: var(--fs-sm); font-weight: 500; }
	.badtxt { color: var(--bad); }
	.failcard {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		flex-wrap: wrap;
	}
	.failcard p { margin: 0; }
	.msect {
		font-size: var(--fs-base);
		font-weight: 600;
		margin: 0;
	}
	.mlist {
		overflow: hidden;
	}
	.mlist .mrow {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 56px;
		padding: 10px 14px;
		border-top: 1px solid var(--border);
	}
	.mlist .mrow:first-child {
		border-top: 0;
	}
	.mname {
		flex: 1 1 auto;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.mline { display: block; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--fs-base); font-weight: 500; }
	.mtitle { font-size: var(--fs-base); font-weight: 600; }
	.msub { font-size: var(--fs-sm); font-weight: 450; }
	.mchip {
		flex: none;
		font-size: var(--fs-sm);
		font-weight: 700;
		white-space: nowrap;
	}
	.mchip.ok {
		color: var(--good);
	}
	.mchip.bad {
		color: var(--bad);
	}
	/* real buttons so the rows are keyboard reachable, reset to read like the plain rows */
	.mlist button.mrow {
		width: 100%;
		background: none;
		border: 0;
		border-top: 1px solid var(--border);
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
		transition: background-color 0.2s ease;
	}
	.mlist button.mrow:first-child {
		border-top: 0;
	}
	.mlist button.mrow:not(.pulsing):hover {
		background: var(--surface-2);
	}
	.mlist button.mrow:focus-visible {
		outline: 2px solid var(--text-3);
		outline-offset: -2px;
	}
	.entries th.cls,
	.entries td.cls {
		width: 42%;
	}
	.cname {
		padding: 0;
		background: none;
		border: 0;
		color: inherit;
		font: inherit;
		font-size: var(--fs-md);
		font-weight: 600;
		text-align: left;
		cursor: pointer;
	}
	.cname:hover {
		text-decoration: underline;
	}
	.cname:focus-visible {
		outline: 2px solid var(--text-3);
		outline-offset: 3px;
		border-radius: 4px;
	}
	.go {
		cursor: pointer;
	}
	.count {
		margin-left: 8px;
		font-size: var(--fs-sm);
		font-weight: 500;
	}
	.mdate {
		flex: none;
		width: 40px;
		display: flex;
		flex-direction: column;
		gap: 2px;
		font-size: var(--fs-base);
		font-weight: 650;
		font-variant-numeric: tabular-nums;
	}
	.mdate span { font-size: var(--fs-sm); font-weight: 500; }
	.erow .code { width: auto; }
	.code.bad {
		color: var(--bad);
	}
	.mtag {
		color: var(--text-2);
	}
	.mempty {
		padding: 16px 14px;
	}
	.mtag.bad {
		color: var(--bad);
	}
	.ehead {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.ehead h2 {
		margin-bottom: 0;
	}
	/* capped by height not row count so it reads as cut off at any width, the fade eats the last row */
	.cutwrap {
		position: relative;
		overflow: hidden;
	}
	.cutwrap.cut {
		max-height: 300px;
	}
	.cutwrap.cut::after {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		height: 110px;
		background: linear-gradient(to bottom, transparent, var(--surface));
		pointer-events: none;
	}
	.all {
		width: 100%;
		justify-content: center;
		gap: 6px;
		margin-top: 10px;
		padding: 7px 12px;
		font-size: var(--fs-sm);
		background: var(--surface-2);
	}
	.mcard {
		padding: 0;
		overflow: hidden;
	}
	.mcard .all {
		margin: 0;
		border: 0;
		border-top: 1px solid var(--border);
		border-radius: 0;
		padding: 13px 12px;
	}
	.rowbtn {
		padding: 5px 11px;
		font-size: var(--fs-sm);
		gap: 5px;
	}

	/* per-class entries popup, same shape as the gpa one */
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
		overscroll-behavior: contain;
		display: flex;
		flex-direction: column;
		gap: 4px;
		-webkit-mask-image: linear-gradient(to bottom, transparent, #000 var(--fd-t), #000 calc(100% - var(--fd-b)), transparent);
		mask-image: linear-gradient(to bottom, transparent, #000 var(--fd-t), #000 calc(100% - var(--fd-b)), transparent);
		transition: --fd-t 0.2s ease, --fd-b 0.2s ease;
	}
	.scroll.fdt { --fd-t: 28px; }
	.scroll.fdb { --fd-b: 36px; }
	:global(:root[data-motion='reduce']) .scroll { transition: none; }
	@media (min-width: 761px) {
		/* 78px = shell + page padding from +layout.svelte */
		.page {
			display: flex;
			flex-direction: column;
			height: max(calc(100dvh - 78px), 420px);
			min-height: 0;
		}
		.htitle,
		.tiles {
			flex: none;
		}
		.htitle {
			margin-bottom: 12px;
		}
		.dpage {
			flex: 1;
			min-height: 0;
			display: flex;
			flex-direction: column;
		}
		.cols {
			flex: 1;
			min-height: 0;
		}
		.cols .entries,
		.class-card {
			display: flex;
			flex-direction: column;
			min-height: 0;
			overflow: hidden;
			padding-block: 14px;
		}
		.entries .prev {
			flex: 1;
			min-height: 0;
			margin-top: 8px;
		}
		.entries .prev.cut {
			max-height: none;
		}
		/* fixed layout so a long class name or reason truncates and each mark stays one line */
		.prev table {
			table-layout: fixed;
			width: 100%;
		}
		.prev th:nth-child(1) {
			width: 27%;
		}
		.prev th:nth-child(2) {
			width: 13%;
		}
		.prev th:nth-child(3) {
			width: 28%;
		}
		/* the popup's table was auto width, so long class names squeezed the date */
		.scroll.entries table { table-layout: fixed; width: 100%; }
		.scroll.entries th:nth-child(1) { width: 34%; }
		.scroll.entries th:nth-child(2) { width: 12%; }
		.scroll.entries th.cls { width: 24%; }
		.scroll.entries td { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
		.prev td,
		.prev th,
		.cscroll td,
		.cscroll th {
			padding: 5px 8px;
			font-size: var(--fs-sm);
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
		}
		.prev .entry {
			min-width: 0;
		}
		.prev .entry .muted {
			overflow: hidden;
			text-overflow: ellipsis;
		}
		.prev .cname { max-width: 100%; overflow: hidden; text-overflow: ellipsis; vertical-align: bottom; }
		.prev .code {
			width: 40px;
			font-size: var(--fs-sm);
		}
		.cscroll td.num {
			font-size: clamp(1rem, 1.6vw, 1.35rem);
			font-weight: 600;
		}
		.cols .all {
			margin-top: 8px;
		}
	}
	@media (min-width: 761px) and (max-width: 900px) {
		.cols {
			grid-template-columns: 1fr;
			grid-auto-rows: minmax(0, 1fr);
		}
	}
	@media (max-width: 760px) {
		.close { display: none; }
	}
	@media (max-width: 760px) {
		.htitle { margin-bottom: 16px; }
		.tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-bottom: 0; }
		.tile { min-height: 0; padding: 14px 10px 12px; text-align: center; }
		.tile strong { font-size: var(--fs-xl); font-weight: 800; line-height: 1; }
		.tile span { font-size: var(--fs-sm); color: var(--text-3); white-space: nowrap; }
		.mpage { flex-direction: column; gap: 16px; margin-top: 16px; }
		.mobile-only.mpage { display: flex; }
		.msec { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
		.chead.m { margin: 0; }
		.mcard .all { min-height: 44px; }
		.codes { padding: 0; overflow: hidden; }
		.codes summary {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 12px;
			min-height: 44px;
			padding: 0 14px;
			font-size: var(--fs-base);
			font-weight: 600;
			cursor: pointer;
			list-style: none;
		}
		.codes summary::-webkit-details-marker { display: none; }
		.codes summary :global(svg) { flex: none; color: var(--text-3); transform: rotate(90deg); transition: transform 0.2s ease; }
		.codes[open] summary :global(svg) { transform: rotate(-90deg); }
		.codes summary:focus-visible { outline: 2px solid var(--text-3); outline-offset: -2px; border-radius: var(--radius); }
		.codes dl { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 4px 14px 0; }
		.codes dl:last-child { padding-bottom: 14px; }
		.codes dl div { display: flex; align-items: baseline; gap: 12px; min-width: 0; }
		.codes dt { width: 44px; }
		.codes dd { flex: 1; min-width: 0; margin: 0; font-size: var(--fs-sm); }
		.codes p { margin: 0; padding: 12px 14px 14px; font-size: var(--fs-sm); }
		.phead h2 { display: flex; align-items: baseline; min-width: 0; }
		.ptitle { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
		.count { flex: none; }
		.scroll .mlist .mrow { padding-inline: 0; }
		/* same sizing as the gpa tab */
		h1 {
			font-size: var(--fs-lg);
			font-weight: 700;
			letter-spacing: -0.02em;
		}
		.desktop-only {
			display: none;
		}
		.mobile-only {
			display: block;
		}
		.back {
			display: flex;
			width: 40px;
			height: 40px;
			margin-left: -10px;
		}
	}
	:global(:root[data-motion='reduce']) .codes summary :global(svg) { transition: none; }
</style>
