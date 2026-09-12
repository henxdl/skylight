<script lang="ts">
	import { tick } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import {
		classAttendanceSummaries,
		entriesOn,
		schoolYearOf,
		weekdayRotationCode,
		type ClassAttendanceSummary
	} from '@skylight/core';
	import Icon from '$lib/components/Icon.svelte';
	import { ms } from '$lib/motion';
	import { app } from '$lib/state.svelte';
	import { fmtDate, isoToday, prettyCourse } from '$lib/derive';

	const att = $derived(app.snapshot?.attendance ?? null);
	const schedule = $derived(app.snapshot?.schedule ?? null);

	// schedule can differ by date, so this isn't just today's schedule
	function classFor(date: string, period: string): string | null {
		const day = weekdayRotationCode(date);
		if (!schedule || !day) return null;
		const hit = entriesOn(schedule, day, date).find((e) => e.period === period);
		return hit ? prettyCourse(hit.course) : null;
	}

	const meaning = (code: string) => att?.legend.types[code] ?? null;
	const reason = (code: string | null) => (code ? (att?.legend.reasons[code] ?? code) : null);
	const fmt = (n: number | null) => (n == null ? '–' : String(n));

	// only ap/math/english count for exemption, so `covered` filters the rest out, not just unmarks them
	// sorted by period so the table reads like a schedule
	const classRows = $derived(
		att
			? classAttendanceSummaries(att, schedule)
					.filter((r) => r.covered)
					.sort((a, b) => Number(a.periods[0] ?? 0) - Number(b.periods[0] ?? 0))
			: []
	);

	// every class with an entry, not just the exemption-eligible ones above - the entries list
	// is organised by period, one row per class, full dated detail moves into a popup per class
	const allRows = $derived(
		att
			? classAttendanceSummaries(att, schedule).sort(
					(a, b) => Number(a.periods[0] ?? 0) - Number(b.periods[0] ?? 0)
				)
			: []
	);

	interface AttEntry {
		date: string;
		weekday: string;
		period: string;
		type: string;
		reasonCode: string | null;
	}
	// resolved on open rather than kept around per row, there's no need to hold every class's
	// full history in memory for a list that only shows counts
	function entriesFor(course: string): AttEntry[] {
		if (!att) return [];
		const out: AttEntry[] = [];
		for (const d of att.days)
			for (const m of d.marks)
				if (classFor(d.date, m.period) === course)
					out.push({ date: d.date, weekday: d.weekday, period: m.period, type: m.type, reasonCode: m.reason ?? null });
		return out;
	}

	let openRow = $state<ClassAttendanceSummary | null>(null);
	let panel = $state<HTMLDivElement | null>(null);
	let opener: HTMLElement | null = null;
	function openEntries(r: ClassAttendanceSummary, e: MouseEvent) {
		opener = e.currentTarget as HTMLElement;
		openRow = r;
		void tick().then(() => panel?.focus());
	}
	function closeEntries() {
		openRow = null;
		opener?.focus();
		opener = null;
	}
	function onKeydown(e: KeyboardEvent) {
		if (openRow && e.key === 'Escape') closeEntries();
	}

	// phone-only: glance tiles and card lists instead of the tables
	const mTiles = $derived(
		att
			? [
					{ label: 'Absences', value: att.totals.daysAbsent, color: att.totals.daysAbsent ? 'var(--warn)' : undefined },
					{ label: 'Tardies', value: att.totals.tardies, color: undefined },
					{ label: 'Unexcused', value: att.totals.daysUnexcused, color: att.totals.daysUnexcused ? 'var(--bad)' : undefined }
				]
			: []
	);
</script>

<svelte:head><title>Attendance · Skylight</title></svelte:head>

<svelte:window onkeydown={onKeydown} />

<div class="htitle">
	<!-- phone-only: attendance isn't on the bottom nav, so it needs its own way back -->
	<a href="/app" class="back" aria-label="Back to home"><Icon name="back" size={18} /></a>
	<h1>Attendance</h1>
</div>

{#if !att}
	<div class="card">
		<p class="muted">
			Attendance couldn't be read from Skyward on the last sync. Try syncing again.
		</p>
	</div>
{:else}
	<p class="muted sub">{schoolYearOf(isoToday())} school year.</p>

	<div class="desktop-only">
		{#if !Object.values(att.totals).some((v) => v != null)}
			<p class="faint small">
				Skyward isn't showing year-to-date totals right now, so here are the entries themselves.
			</p>
		{:else}
			<div class="tiles stagger">
				<div class="card tile">
					<strong class="num">{fmt(att.totals.daysAbsent)}</strong><span>Days absent</span>
				</div>
				<div class="card tile">
					<strong class="num">{fmt(att.totals.daysExcused)}</strong><span>Excused</span>
				</div>
				<div class="card tile">
					<strong class="num" style:color={att.totals.daysUnexcused ? 'var(--bad)' : undefined}
						>{fmt(att.totals.daysUnexcused)}</strong
					><span>Unexcused</span>
				</div>
				<div class="card tile">
					<strong class="num">{fmt(att.totals.tardies)}</strong><span>Tardies</span>
				</div>
			</div>
		{/if}

		{#if classRows.length > 0}
			<div class="card class-card">
				<h2>Exemption by attendance</h2>
				<table>
					<thead
						><tr
							><th>Class</th><th>Period</th><th class="num">Absences</th><th class="num">Tardies</th
							><th class="c">Exemption</th></tr
						></thead
					>
					<tbody>
						{#each classRows as r (r.course)}
							<tr>
								<td data-label="Class">{prettyCourse(r.course)}</td>
								<td class="num muted" data-label="Period">{r.periods.join('/')}</td>
								<td class="num" data-label="Absences">{r.absences}</td>
								<td class="num muted" data-label="Tardies">{r.tardies}</td>
								<td class="c" data-label="Exemption"
									><span class="status" class:ok={r.exempt} class:bad={!r.exempt}
										>{r.exempt ? 'Exempt' : 'Not exempt'}</span
									></td
								>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}

		<div class="card entries">
			<h2>Entries by class period</h2>
			{#if att.days.length === 0}
				<p class="muted">Nothing recorded. Perfect attendance so far.</p>
			{:else}
				<table>
					<thead><tr><th>Period</th><th>Class</th><th class="num">Absences</th><th class="num">Tardies</th><th></th></tr></thead>
					<tbody class="cascade">
						{#each allRows as r (r.course)}
							<tr>
								<td class="num muted" data-label="Period">{r.periods.join('/')}</td>
								<td data-label="Class">{prettyCourse(r.course)}</td>
								<td class="num" data-label="Absences">{r.absences}</td>
								<td class="num muted" data-label="Tardies">{r.tardies}</td>
								<td class="c" data-label="Entries">
									<button class="btn rowbtn" type="button" onclick={(e) => openEntries(r, e)}
										>View<Icon name="arrow" size={13} /></button
									>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{/if}
		</div>
	</div>

	<!-- phone-only: card lists, no column headers to cram in -->
	<div class="mobile-only">
		{#if mTiles.length}
			<div class="mtiles stagger">
				{#each mTiles as t (t.label)}
					<div class="card mtile">
						<strong class="num" style:color={t.color}>{fmt(t.value)}</strong>
						<span>{t.label}</span>
					</div>
				{/each}
			</div>
		{/if}

		{#if classRows.length > 0}
			<h2 class="msect">Exam exemption eligibility</h2>
			<div class="card mlist">
				{#each classRows as r (r.course)}
					<div class="mrow">
						<div class="mname">
							<span class="mtitle">{prettyCourse(r.course)}</span>
							<span class="faint mcap">{r.absences} absence{r.absences === 1 ? '' : 's'} this semester</span>
						</div>
						<span class="mchip" class:ok={r.exempt} class:bad={!r.exempt}>{r.exempt ? 'Eligible' : 'Not exempt'}</span>
					</div>
				{/each}
			</div>
		{/if}

		<h2 class="msect">Entries by class period</h2>
		<div class="card mlist">
			{#if att.days.length === 0}
				<p class="muted mempty">Nothing recorded. Perfect attendance so far.</p>
			{/if}
			{#each allRows as r (r.course)}
				<button type="button" class="mrow mrowbtn" onclick={(e) => openEntries(r, e)}>
					<span class="mdate faint">P{r.periods.join('/')}</span>
					<span class="mname mtitle">{prettyCourse(r.course)}</span>
					<span class="mtag">{r.absences} abs · {r.tardies} tdy</span>
					<Icon name="back" size={14} />
				</button>
			{/each}
		</div>
	</div>
{/if}

{#if openRow}
	<div class="popup-backdrop" aria-hidden="true" onclick={closeEntries} transition:fade={{ duration: ms(200) }}></div>
	<!-- the wrap covers the backdrop, so a click on its own padding is the outside click -->
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -- escape closes it from the window keydown -->
	<div class="wrap" onclick={(e) => e.target === e.currentTarget && closeEntries()}>
		<div
			class="panel popup-surface"
			role="dialog"
			aria-modal="true"
			aria-labelledby="entries-popup-title"
			bind:this={panel}
			tabindex="-1"
			transition:fly={{ y: 16, duration: ms(260), easing: cubicOut }}
		>
			<div class="phead">
				<h2 id="entries-popup-title">{prettyCourse(openRow.course)}</h2>
				<button class="close" type="button" onclick={closeEntries} aria-label="Close"
					><Icon name="x" size={18} /></button
				>
			</div>
			<div class="scroll">
				{#each entriesFor(openRow.course) as e (e.date + e.period)}
					<div class="erow">
						<span class="edate">{fmtDate(e.date)} <span class="faint">{e.weekday}</span></span>
						<div class="entry">
							<span class="code">{e.type}</span>
							<span class="muted"
								>{meaning(e.type) ?? ''}{#if e.reasonCode}<span class="faint"> · {reason(e.reasonCode)}</span>{/if}</span
							>
						</div>
					</div>
				{:else}
					<p class="muted">No entries for this class.</p>
				{/each}
			</div>
		</div>
	</div>
{/if}

<style>
	.sub {
		margin: 4px 0 16px;
		font-size: 0.85rem;
	}
	.tiles {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 16px;
		margin-bottom: 16px;
	}
	.tile {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 6px;
		min-height: 110px;
	}
	.tile strong {
		font-size: 1.9rem;
		font-weight: 600;
	}
	.tile span {
		color: var(--text-2);
		font-size: 0.85rem;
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
		text-align: center;
		padding: 1px 0;
		border-radius: 999px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		font-size: 0.8rem;
		font-weight: 600;
	}
	tr:not(.first) td {
		border-top-color: transparent;
	}
	h2 {
		margin-bottom: 10px;
	}
	.class-card {
		margin-bottom: 16px;
	}
	/* default cell spacing left gaps in the row hover */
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
		padding: 3px 10px;
		border-radius: 999px;
		font-size: 0.78rem;
		font-weight: 600;
	}
	.status.ok {
		color: var(--good);
		background: color-mix(in srgb, var(--good) 15%, transparent);
	}
	.status.bad {
		color: var(--bad);
		background: color-mix(in srgb, var(--bad) 15%, transparent);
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
	.class-card tbody td:first-child::before,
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
	.class-card tbody tr:hover,
	.entries tbody tr:hover {
		background: var(--surface-2);
		box-shadow: var(--shadow);
	}
	.class-card tbody tr:hover td:first-child::before,
	.entries tbody tr:hover td:first-child::before {
		opacity: 1;
		transform: scaleY(1);
	}
	.class-card tbody tr:hover .muted,
	.entries tbody tr:hover .muted {
		color: var(--text);
	}
	.mobile-only {
		display: none;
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
		width: 28px;
		height: 28px;
		margin-left: -6px;
		color: var(--text-2);
		flex: none;
	}

	.mtiles {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 10px;
	}
	.mtile {
		padding: 22px 10px 20px;
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
	}
	.mtile strong {
		font-size: 1.9rem;
		font-weight: 800;
		line-height: 1;
		letter-spacing: -0.02em;
	}
	.mtile span {
		font-size: 11px;
		margin-top: 9px;
		color: var(--text-3);
	}
	.msect {
		font-size: 0.9375rem;
		font-weight: 600;
		margin: 26px 0 10px;
	}
	.mlist {
		overflow: hidden;
	}
	.mlist .mrow {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 16px 14px;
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
		gap: 3px;
	}
	.mtitle {
		font-size: 0.9375rem;
		font-weight: 600;
	}
	.mcap {
		font-size: 12px;
	}
	.mchip {
		flex: none;
		font-size: 11px;
		font-weight: 700;
		padding: 5px 10px;
		border-radius: 999px;
		white-space: nowrap;
	}
	.mchip.ok {
		color: var(--good);
		background: color-mix(in srgb, var(--good) 14%, transparent);
	}
	.mchip.bad {
		color: var(--warn);
		background: color-mix(in srgb, var(--warn) 16%, transparent);
	}
	.mdate {
		flex: none;
		width: 42px;
		font-size: 0.75rem;
		font-weight: 700;
	}
	.mlist .mname {
		font-size: 0.8125rem;
		font-weight: 500;
	}
	.mtag {
		flex: none;
		font-size: 10.5px;
		font-weight: 700;
		color: var(--text-2);
	}
	.mempty {
		padding: 16px 14px;
	}
	/* same shape as .mrow, just a real button so the whole row is one tap target */
	.mrowbtn {
		width: 100%;
		background: none;
		border: 0;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.mrowbtn :global(svg) {
		flex: none;
		color: var(--text-3);
	}

	.rowbtn {
		padding: 5px 11px;
		font-size: 0.82rem;
		gap: 5px;
	}

	/* per-class entries popup, same shape as the gpa one */
	.wrap {
		position: fixed;
		inset: 0;
		z-index: 40;
		display: grid;
		place-items: center;
		padding: 24px;
	}
	.panel {
		width: min(480px, 100%);
		max-height: min(85vh, 640px);
		display: flex;
		flex-direction: column;
		padding: 18px 20px;
	}
	.panel:focus-visible {
		outline: 2px solid var(--text-3);
		outline-offset: 3px;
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
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.erow {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 9px 2px;
		border-top: 1px solid var(--border);
	}
	.erow:first-child {
		border-top: 0;
	}
	.edate {
		flex: none;
		font-size: 0.85rem;
	}

	@media (max-width: 700px) {
		/* same sizing as the gpa tab */
		h1 {
			font-size: 1.75rem;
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
		}
	}
</style>
