<script lang="ts">
	import {
		classAttendanceSummaries,
		entriesOn,
		schoolYearOf,
		weekdayRotationCode
	} from '@skylight/core';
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
</script>

<svelte:head><title>Attendance · Skylight</title></svelte:head>

<h1>Attendance</h1>

{#if !att}
	<div class="card">
		<p class="muted">
			Attendance couldn't be read from Skyward on the last sync. Try syncing again.
		</p>
	</div>
{:else}
	<p class="muted sub">{schoolYearOf(isoToday())} school year.</p>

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
		<h2>Entries</h2>
		{#if att.days.length === 0}
			<p class="muted">Nothing recorded. Perfect attendance so far.</p>
		{:else}
			<table>
				<thead><tr><th>Date</th><th>Period</th><th>Class</th><th>Code</th></tr></thead>
				<tbody class="cascade">
					{#each att.days as d (d.id)}
						{#each d.marks as m, i (m.period)}
							<tr class:first={i === 0}>
								<td data-label="Date"
									>{#if i === 0}{fmtDate(d.date)} <span class="faint">{d.weekday}</span>{/if}</td
								>
								<td class="num" data-label="Period">{m.period}</td>
								<td class="muted" data-label="Class">{classFor(d.date, m.period) ?? '–'}</td>
								<td data-label="Code">
									<div class="entry">
										<span class="code">{m.type}</span>
										<span class="muted"
											>{meaning(m.type) ?? ''}{#if m.reason}<span class="faint">
													· {reason(m.reason)}</span
												>{/if}</span
										>
									</div>
								</td>
							</tr>
						{:else}
							<tr class="first"
								><td data-label="Date">{fmtDate(d.date)} <span class="faint">{d.weekday}</span></td
								><td colspan="3" class="muted" data-label="Status">Recorded</td></tr
							>
						{/each}
					{/each}
				</tbody>
			</table>
		{/if}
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
	/* inset shadow, not a border, for the left accent bar so the hover can transition without a layout shift */
	.class-card tbody td,
	.entries tbody td {
		transition:
			background-color 0.18s ease,
			box-shadow 0.18s ease,
			color 0.18s ease;
	}
	.class-card tbody tr:hover td,
	.entries tbody tr:hover td {
		background: var(--surface-2);
	}
	.class-card tbody tr:hover .muted,
	.entries tbody tr:hover .muted,
	.entries tbody tr:hover .faint {
		color: var(--text);
	}
	.class-card tbody tr:hover td:first-child {
		box-shadow: inset 3px 0 0 var(--accent);
		border-top-left-radius: 10px;
		border-bottom-left-radius: 10px;
	}
	/* a continuation row's own date cell is left empty (the date is only printed on the first mark of
	   each day), so anchoring the accent bar there floated it over blank space; anchor it to the
	   period cell instead - the first cell that actually has something in it on those rows */
	.entries tbody tr.first:hover td:first-child {
		box-shadow: inset 3px 0 0 var(--accent);
		border-top-left-radius: 10px;
		border-bottom-left-radius: 10px;
	}
	.entries tbody tr:not(.first):hover td:nth-child(2) {
		box-shadow: inset 3px 0 0 var(--accent);
		border-top-left-radius: 10px;
		border-bottom-left-radius: 10px;
	}
	.class-card tbody tr:hover td:last-child,
	.entries tbody tr:hover td:last-child {
		border-top-right-radius: 10px;
		border-bottom-right-radius: 10px;
	}
	@media (max-width: 700px) {
		.tiles {
			grid-template-columns: repeat(2, 1fr);
		}
		.card {
			overflow-x: auto;
		}
		/* phones: no column headers, each row becomes a card with its labels above the values */
		thead {
			display: none;
		}
		table,
		tbody {
			display: block;
		}
		tbody {
			display: flex;
			flex-direction: column;
			gap: 10px;
		}
		tr {
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 10px 12px;
			padding: 12px 14px;
			border: 1px solid var(--border);
			border-radius: 14px;
		}
		td {
			display: flex;
			flex-direction: column;
			gap: 2px;
			min-width: 0;
			padding: 0;
			border: 0;
			text-align: left;
		}
		td[data-label]::before {
			content: attr(data-label);
			font-size: 0.7rem;
			color: var(--text-3);
			font-weight: 500;
		}
		.class-card td:first-child,
		.entries td:nth-child(3),
		.entries td:nth-child(4) {
			grid-column: 1 / -1;
		}
		.entries tr:not(.first) {
			margin-top: -6px;
		}
		.entries tr:not(.first) td:first-child {
			display: none;
		}
		.class-card tbody tr:hover td,
		.entries tbody tr:hover td {
			background: none;
		}
		.class-card tbody tr:hover td:first-child,
		.entries tbody tr:hover td:first-child {
			box-shadow: none;
			border-radius: 0;
		}
		.class-card tbody tr:hover td:last-child,
		.entries tbody tr:hover td:last-child {
			border-radius: 0;
		}
	}
</style>
