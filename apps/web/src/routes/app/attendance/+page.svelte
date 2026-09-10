<script lang="ts">
	import { tick } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';
	import {
		ATTENDANCE_EXEMPTION_CONFIG,
		classAttendanceSummaries,
		entriesOn,
		excusalOf,
		schoolYearOf,
		weekdayRotationCode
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
	const classRows = $derived(
		att ? classAttendanceSummaries(att, schedule).filter((r) => r.covered) : []
	);

	// every class, not just the exemption-covered ones, so each period can show its own counts
	const allRows = $derived(
		att
			? classAttendanceSummaries(att, schedule, { ...ATTENDANCE_EXEMPTION_CONFIG, covered: () => true })
			: []
	);

	interface Entry {
		id: string;
		date: string;
		weekday: string;
		type: string;
		reason: string | null;
		kind: 'excused' | 'unexcused' | 'unspecified';
	}
	interface Per {
		period: string;
		name: string | null;
		absences: number | null;
		tardies: number | null;
		entries: Entry[];
	}

	// schedule periods plus any that only show up in the marks, so an old class still has its entries
	const pers = $derived.by((): Per[] => {
		if (!att) return [];
		const byPer = new Map<string, Entry[]>();
		for (const e of schedule?.entries ?? []) if (!byPer.has(e.period)) byPer.set(e.period, []);
		for (const d of att.days) {
			for (const m of d.marks) {
				const list = byPer.get(m.period) ?? [];
				list.push({
					id: d.id,
					date: d.date,
					weekday: d.weekday,
					type: m.type,
					reason: m.reason,
					kind: excusalOf(m, att.legend)
				});
				byPer.set(m.period, list);
			}
		}
		return [...byPer.entries()]
			.sort(([a], [b]) => Number(a) - Number(b) || a.localeCompare(b))
			.map(([period, entries]): Per => {
				const r = allRows.find((x) => x.periods.includes(period));
				const first = entries[0];
				return {
					period,
					name: r ? prettyCourse(r.course) : first ? classFor(first.date, period) : null,
					absences: r?.absences ?? null,
					tardies: r?.tardies ?? null,
					entries
				};
			});
	});

	// the entries list is long, so a period's full history opens in a popup instead of sitting inline
	let open = $state<string | null>(null);
	const shown = $derived(pers.find((p) => p.period === open) ?? null);
	let panel = $state<HTMLDivElement | null>(null);
	let opener: HTMLElement | null = null;

	function openPer(period: string, e: MouseEvent) {
		opener = e.currentTarget as HTMLElement;
		open = period;
		void tick().then(() => panel?.focus());
	}
	function closePer() {
		open = null;
		opener?.focus();
		opener = null;
	}
	function onKeydown(e: KeyboardEvent) {
		if (open && e.key === 'Escape') closePer();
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
				Skyward isn't showing year-to-date totals right now, so here are the classes themselves.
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
	</div>
	<h2 class="psect">By class period</h2>
	<div class="card plist">
		<div class="prow phead" aria-hidden="true">
			<span class="pnum">Period</span>
			<span class="pname">Class</span>
			<span class="num pcount">Absences</span>
			<span class="num pcount">Tardies</span>
		</div>
		{#each pers as p (p.period)}
			<button class="prow" type="button" onclick={(e) => openPer(p.period, e)}>
				<span class="pnum num">{p.period}</span>
				<span class="pname">{p.name ?? '–'}</span>
				<span class="num pcount">{fmt(p.absences)}</span>
				<span class="num pcount muted">{fmt(p.tardies)}</span>
			</button>
		{:else}
			<p class="muted pempty">Nothing recorded. Perfect attendance so far.</p>
		{/each}
	</div>

	{#if shown}
		<div
			class="popup-backdrop"
			aria-hidden="true"
			onclick={closePer}
			transition:fade={{ duration: ms(200) }}
		></div>
		<!-- the wrap covers the backdrop, so a click on its own padding is the outside click -->
		<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -- escape closes it from the window keydown -->
		<div class="wrap" onclick={(e) => e.target === e.currentTarget && closePer()}>
			<div
				class="panel popup-surface"
				role="dialog"
				aria-modal="true"
				aria-labelledby="att-per-title"
				bind:this={panel}
				tabindex="-1"
				transition:fly={{ y: 16, duration: ms(260), easing: cubicOut }}
			>
				<div class="ptop">
					<h2 id="att-per-title">Period {shown.period}{shown.name ? ` · ${shown.name}` : ''}</h2>
					<button class="close" type="button" onclick={closePer} aria-label="Close"
						><Icon name="x" size={18} /></button
					>
				</div>
				<div class="scroll">
					{#if shown.entries.length === 0}
						<p class="muted">Nothing recorded. Perfect attendance so far.</p>
					{:else}
						<table>
							<thead><tr><th>Date</th><th>Code</th><th>Status</th></tr></thead>
							<tbody>
								{#each shown.entries as e (e.id)}
									<tr>
										<td>{fmtDate(e.date)} <span class="faint">{e.weekday}</span></td>
										<td>
											<div class="entry">
												<span class="code">{e.type}</span>
												<span class="muted"
													>{meaning(e.type) ?? ''}{#if e.reason}<span class="faint">
															· {reason(e.reason)}</span
														>{/if}</span
												>
											</div>
										</td>
										<td class="tag" class:bad={e.kind === 'unexcused'}
											>{e.kind === 'unexcused' ? 'Unexcused' : e.kind === 'excused' ? 'Excused' : ''}</td
										>
									</tr>
								{/each}
							</tbody>
						</table>
					{/if}
				</div>
			</div>
		</div>
	{/if}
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
	h2 {
		margin-bottom: 10px;
	}
	.class-card {
		margin-bottom: 16px;
	}
	/* default cell spacing left gaps in the row hover */
	.class-card table {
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
	.class-card tbody tr {
		transition:
			background-color 0.18s ease,
			box-shadow 0.18s ease;
	}
	.class-card tbody td {
		transition: color 0.18s ease;
	}
	/* accent bar on the first cell, a bare <tr> can't reliably host a positioned ::before */
	.class-card tbody td:first-child {
		position: relative;
	}
	.class-card tbody td:first-child::before {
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
	.class-card tbody tr:hover {
		background: var(--surface-2);
		box-shadow: var(--shadow);
	}
	.class-card tbody tr:hover td:first-child::before {
		opacity: 1;
		transform: scaleY(1);
	}
	.class-card tbody tr:hover .muted {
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

	.psect {
		margin: 16px 0 10px;
	}
	.plist {
		padding: 0;
		overflow: hidden;
	}
	.prow {
		display: grid;
		grid-template-columns: 64px minmax(0, 1fr) 90px 90px;
		align-items: center;
		gap: 12px;
		width: 100%;
		padding: 12px 16px;
		border: 0;
		border-top: 1px solid var(--border);
		background: none;
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
		transition: background-color 0.18s ease;
	}
	.prow.phead {
		border-top: 0;
		padding: 10px 16px;
		color: var(--text-3);
		font-size: var(--fs-xs);
		cursor: default;
	}
	button.prow:hover {
		background: var(--surface-2);
	}
	button.prow:focus-visible {
		outline: 2px solid var(--text-3);
		outline-offset: -2px;
	}
	.pnum {
		font-weight: 600;
	}
	.pcount {
		text-align: right;
	}
	.pempty {
		padding: 16px;
	}
	.tag {
		color: var(--text-2);
		font-size: 0.8rem;
		font-weight: 600;
	}
	.tag.bad {
		color: var(--bad);
	}
	.wrap {
		position: fixed;
		inset: 0;
		z-index: 40;
		display: grid;
		place-items: center;
		padding: 24px;
	}
	.panel {
		width: min(640px, 100%);
		max-height: min(85vh, 760px);
		display: flex;
		flex-direction: column;
		padding: 18px 20px;
	}
	.panel:focus-visible {
		outline: 2px solid var(--text-3);
		outline-offset: 3px;
	}
	.ptop {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-bottom: 10px;
	}
	.ptop h2 {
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
	/* header stays put while a long list scrolls under it, so the columns stay labelled */
	.scroll th {
		position: sticky;
		top: 0;
		background: var(--surface);
	}

	@media (max-width: 700px) {
		.prow {
			grid-template-columns: 40px minmax(0, 1fr) 56px 56px;
			gap: 8px;
			padding: 14px;
		}
		.wrap {
			padding: 12px;
		}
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
