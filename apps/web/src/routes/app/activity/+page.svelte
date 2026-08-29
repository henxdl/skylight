<script lang="ts">
	import { onMount } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fly } from 'svelte/transition';
	import { briefEvent, type ChangeEvent } from '@skylight/core';
	import { goto } from '$app/navigation';
	import { appHref } from '$lib/site';
	import { openCourseSheet } from '$lib/components/ClassDetailSheet.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { gradeColor } from '$lib/color';
	import { ms } from '$lib/motion';
	import { app } from '$lib/state.svelte';
	import { dayLabel, districtDate, fmtPct, fmtPts, periodLabel } from '$lib/derive';

	// captured once at mount so "new" tags stay up for this visit even after markSeen runs
	const seenBefore = app.seenAt;
	onMount(() => app.markSeen());

	// activity is newest-first already, this just slots sync-sets into their day
	const groups = $derived.by(() => {
		const out: { key: string; label: string; sets: typeof app.activity }[] = [];
		for (const set of app.activity) {
			const key = districtDate(set.at);
			const last = out.at(-1);
			if (last?.key === key) last.sets.push(set);
			else out.push({ key, label: dayLabel(key), sets: [set] });
		}
		return out;
	});

	// browsing by date is its own interaction (the strip below), not just scrolling past sticky
	// date labels in one long list - falls back to the most recent day whenever the pick is unset
	// or no longer in the list (first load, or today's own activity just arrived)
	let pickedKey = $state<string | null>(null);
	const activeGroup = $derived(groups.find((g) => g.key === pickedKey) ?? groups[0] ?? null);

	const when = (iso: string) =>
		new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
	const isNew = (at: string) => at > seenBefore;
	const hasNew = (g: (typeof groups)[number]) => g.sets.some((s) => isNew(s.at));
	const tone = (b: number | null, a: number | null) =>
		b == null || a == null || Math.abs(a - b) < 0.005
			? 'var(--text-2)'
			: a > b
				? 'var(--good)'
				: 'var(--bad)';
	const signed = (b: number | null, a: number | null) => {
		if (b == null || a == null) return '';
		const d = a - b;
		return `${d > 0.004 ? '+' : d < -0.004 ? '−' : '±'}${Math.abs(d).toFixed(1)}`;
	};

	const moved = (b: { before: number | null; after: number | null }) =>
		b.before != null && b.after != null;

	// course changes open the grades tab on the period they happened in, highlighting the changed rows
	const opensCourse = (e: ChangeEvent): e is Extract<ChangeEvent, { type: 'grade' | 'missing' }> =>
		e.type === 'grade' || e.type === 'missing';

	async function goToCourse(e: ChangeEvent) {
		if (!opensCourse(e)) return;
		await goto(appHref(location.hostname, '/app/grades'));
		openCourseSheet(
			e.courseId,
			e.type === 'grade'
				? { period: e.period, assignmentIds: e.items.map((it) => it.id) }
				: undefined
		);
	}
	function onEventClick(ev: MouseEvent, e: ChangeEvent) {
		if (
			!opensCourse(e) ||
			ev.defaultPrevented ||
			ev.button !== 0 ||
			ev.metaKey ||
			ev.ctrlKey ||
			ev.shiftKey ||
			ev.altKey
		)
			return;
		ev.preventDefault();
		void goToCourse(e);
	}
	function onEventKeydown(ev: KeyboardEvent, e: ChangeEvent) {
		if (!opensCourse(e) || (ev.key !== 'Enter' && ev.key !== ' ')) return;
		ev.preventDefault();
		void goToCourse(e);
	}

	// phone-only: the day strip jumps to a section in one continuous feed instead of switching the
	// whole view, since swiping through everything at once reads better on a small screen than
	// swapping content does
	function scrollToDay(key: string) {
		document.getElementById(`day-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}
	const weekdayAbbr = (key: string) =>
		new Date(`${key}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short' });
	const dayNum = (key: string) => new Date(`${key}T00:00:00`).getDate();
</script>

<svelte:head><title>Activity · Skylight</title></svelte:head>

<div class="wrap">
	<h1>Activity</h1>
	<p class="muted sub">
		New and changed grades, attendance and schedule since your last sync, with what each one did to
		that class's grade.
		{#if !app.remember}
			Changes are compared within this tab only. <a class="link" href="/app/settings"
				>Remember this device</a
			> to hear about changes between visits.
		{/if}
	</p>

	{#if app.activity.length === 0}
		<div class="card empty">
			<p class="muted">
				Nothing yet. When a sync finds a new grade, absence or schedule change, it shows up here.
			</p>
			{#if app.hasCredentials}<p class="faint">
					Auto-check is on. Skylight looks again every 15 minutes while this tab is open.
				</p>{/if}
		</div>
	{:else if activeGroup}
		{#snippet daySection(sets: typeof app.activity)}
			{#each sets as set (set.at)}
				<section class="card" class:new={isNew(set.at)}>
					<header>
						<h2>
							{when(set.at)}{#if isNew(set.at)}<em class="tag">new</em>{/if}
						</h2>
						{#if set.gpaBefore != null && set.gpaAfter != null && Math.abs(set.gpaAfter - set.gpaBefore) >= 0.0005}
							<span class="num small" style:color={tone(set.gpaBefore, set.gpaAfter)}
								>GPA {set.gpaBefore.toFixed(2)} → {set.gpaAfter.toFixed(2)}</span
							>
						{/if}
					</header>

					<ul>
						{#each set.events as e, i (i)}
							{@const b = briefEvent(e)}
							{@const clickable = opensCourse(e)}
							<!-- svelte-ignore a11y_no_noninteractive_tabindex -- role/tabindex/keydown all toggle together, the linter just can't see that from a dynamic role -->
							<li
								class:clickable
								role={clickable ? 'link' : undefined}
								tabindex={clickable ? 0 : undefined}
								onclick={clickable ? (ev: MouseEvent) => onEventClick(ev, e) : undefined}
								onkeydown={clickable ? (ev: KeyboardEvent) => onEventKeydown(ev, e) : undefined}
							>
								<div class="head">
									<div class="t">
										<strong>{b.title}</strong>
										{#if e.type === 'grade' || e.type === 'missing'}<span class="line"
												>{b.line}</span
											>{/if}
									</div>
									{#if moved(b)}
										<span class="move num">
											<span class="faint">{fmtPct(b.before)}</span>
											<Icon name="arrow" size={14} />
											<b style:color={gradeColor(b.after)}>{fmtPct(b.after)}</b>
											<em
												class="chip"
												class:up={(b.delta ?? 0) > 0.004}
												class:down={(b.delta ?? 0) < -0.004}>{signed(b.before, b.after)}</em
											>
										</span>
									{/if}
								</div>

								{#if e.type === 'grade'}
									<ul class="items">
										{#each e.items as it (it.id)}
											<li>
												<span class="nm">{it.name} <span class="faint">· {it.category}</span></span>
												<span class="num" style:color={gradeColor((it.earned / it.possible) * 100)}>
													{#if it.previous}{fmtPts(it.previous.earned)}/{fmtPts(
															it.previous.possible
														)} →
													{/if}{fmtPts(it.earned)}/{fmtPts(it.possible)}
												</span>
											</li>
										{/each}
									</ul>
									{#if e.finalAfter != null && e.before != null && e.after != null}
										<p class="foot num">
											{periodLabel(e.period)}
											{fmtPct(e.before, 2)} → {fmtPct(e.after, 2)}
											<span style:color={tone(e.before, e.after)}>({signed(e.before, e.after)})</span>
										</p>
									{/if}
									{#if e.letterBefore !== e.letterAfter}
										<p class="foot letter" style:color={tone(e.finalBefore, e.finalAfter)}>
											Letter grade {e.letterBefore} → {e.letterAfter}
										</p>
									{/if}
								{:else if e.type === 'attendance'}
									<ul class="items">
										{#each e.days as d (d.id)}<li>
												<span class="nm">{d.date} <span class="faint">{d.weekday}</span></span
												><span
													>{d.marks.map((mk) => `P${mk.period} ${mk.code}`).join(', ') ||
														'recorded'}</span
												>
											</li>{/each}
									</ul>
								{:else if e.type === 'schedule'}
									<ul class="items">
										{#each e.added as a (a)}<li><span class="nm">+ {a}</span></li>{/each}
										{#each e.removed as r (r)}<li><span class="nm">− {r}</span></li>{/each}
									</ul>
								{/if}
							</li>
						{/each}
					</ul>
				</section>
			{/each}
		{/snippet}

		<div class="desktop-only">
			{#if groups.length > 1}
				<nav class="datestrip" aria-label="Day">
					{#each groups as g (g.key)}
						<button
							type="button"
							class="daychip"
							class:on={activeGroup.key === g.key}
							onclick={() => (pickedKey = g.key)}
						>
							{g.label}
							{#if hasNew(g)}<i class="dot" aria-hidden="true"></i>{/if}
						</button>
					{/each}
				</nav>
			{/if}
			{#key activeGroup.key}
				<div class="feed stagger" in:fly={{ x: 14, duration: ms(220), easing: cubicOut }}>
					{@render daySection(activeGroup.sets)}
				</div>
			{/key}
		</div>

		<!-- phone-only: see the scrollToDay comment in the script - one continuous feed with a
		     weekday/day-number/dot chip strip that jumps to a section instead of swapping it out -->
		<nav class="mdaystrip mobile-only" aria-label="Jump to day">
			{#each groups as g (g.key)}
				<button type="button" class="mdaychip" onclick={() => scrollToDay(g.key)}>
					<span class="mwd">{weekdayAbbr(g.key)}</span>
					<span class="num mdom">{dayNum(g.key)}</span>
					<i class="mdot" class:has={hasNew(g)} aria-hidden="true"></i>
				</button>
			{/each}
		</nav>
		<div class="mfeed mobile-only stagger">
			{#each groups as g (g.key)}
				<div id="day-{g.key}" class="mdaygroup">
					<div class="muted mdaylabel">{g.label}</div>
					{@render daySection(g.sets)}
				</div>
			{/each}
		</div>
	{/if}
</div>

<style>
	.sub {
		margin: 4px 0 16px;
		font-size: 0.85rem;
		max-width: 70ch;
	}
	.link {
		text-decoration: underline;
	}
	.empty {
		max-width: 560px;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.empty p {
		margin: 0;
	}
	/* fixed to the viewport so the feed scrolls on its own, h1/.sub/.empty keep their size and .feed takes the rest */
	.wrap {
		display: flex;
		flex-direction: column;
		height: calc(100dvh - 78px);
		min-height: 0;
		overflow: hidden;
	}
	h1,
	.sub,
	.empty,
	.datestrip {
		flex: none;
	}
	/* browsing by date is its own control, not a decoration on the feed - a horizontally-scrolling
	   row of day chips, picked independently of whatever the feed itself is doing */
	.datestrip {
		display: flex;
		gap: 8px;
		overflow-x: auto;
		padding-bottom: 10px;
		margin-bottom: 4px;
	}
	.daychip {
		flex: none;
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 8px 14px;
		border-radius: 999px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text-2);
		font: inherit;
		font-size: 0.85rem;
		font-weight: 550;
		white-space: nowrap;
		cursor: pointer;
		transition:
			color 0.2s ease,
			background-color 0.2s ease,
			border-color 0.2s ease;
	}
	.daychip:hover {
		color: var(--text);
		border-color: var(--text-3);
	}
	.daychip.on {
		color: var(--accent-text);
		background: var(--accent);
		border-color: var(--accent);
	}
	.daychip .dot {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: currentColor;
		opacity: 0.8;
	}
	/* structured rows don't need a narrow reading width, overflow-x:hidden pins it since overflow-y alone makes x compute to auto */
	.feed {
		display: flex;
		flex-direction: column;
		gap: 14px;
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overflow-x: hidden;
		padding-right: 4px;
	}
	section.new {
		border-color: var(--text-3);
	}
	header {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		margin-bottom: 8px;
	}
	h2 {
		font-size: 0.95rem;
	}
	.small {
		font-size: 0.85rem;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	section > ul > li {
		padding: 12px 0;
		border-top: 1px solid var(--border);
	}
	section > ul > li.clickable {
		margin: 0 -10px;
		padding: 12px 10px;
		border-radius: 10px;
		cursor: pointer;
		transition: background-color 0.2s ease;
	}
	section > ul > li.clickable:hover,
	section > ul > li.clickable:focus-visible {
		background: var(--surface-2);
	}
	section > ul > li.clickable:focus-visible {
		outline: 2px solid var(--text-3);
		outline-offset: -2px;
	}

	.head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 14px;
	}
	.t {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.line {
		color: var(--text-2);
		font-size: 0.9rem;
	}
	.move {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		white-space: nowrap;
		flex: none;
	}
	.move b {
		font-weight: 650;
	}
	.chip {
		font-style: normal;
		font-size: 0.78rem;
		font-weight: 650;
		padding: 2px 8px;
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--text-2);
		font-variant-numeric: tabular-nums;
	}
	.chip.up {
		color: var(--good);
		background: color-mix(in srgb, var(--good) 15%, transparent);
	}
	.chip.down {
		color: var(--bad);
		background: color-mix(in srgb, var(--bad) 15%, transparent);
	}

	.items {
		margin: 8px 0 0;
	}
	.items li {
		display: flex;
		gap: 8px;
		justify-content: space-between;
		padding: 3px 0;
		font-size: 0.9rem;
		color: var(--text-2);
	}
	.items .nm {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.foot {
		margin: 6px 0 0;
		font-size: 0.82rem;
		color: var(--text-3);
	}
	.letter {
		font-weight: 600;
	}
	.tag {
		font-style: normal;
		font-size: 0.7rem;
		margin-left: 8px;
		padding: 2px 7px;
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--text-2);
		border: 1px solid var(--border);
		font-weight: 400;
	}

	.mobile-only {
		display: none;
	}

	/* phone-only: see the markup comment above - a weekday/day-number/dot chip that jumps to a
	   section in one continuous feed, instead of the desktop strip that swaps the active group.
	   no display here: .mdaystrip carries .mobile-only too, which already sets display for both
	   widths - redeclaring it at equal specificity would win the cascade by source order and
	   defeat the toggle */
	.mdaystrip {
		gap: 8px;
		overflow-x: auto;
		padding-bottom: 6px;
	}
	.mdaychip {
		flex: none;
		width: 50px;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		padding: 9px 0;
		border-radius: 12px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text-2);
		font: inherit;
		cursor: pointer;
	}
	.mwd {
		font-size: 10px;
		font-weight: 600;
		text-transform: uppercase;
		opacity: 0.7;
	}
	.mdom {
		font-size: 0.9375rem;
		font-weight: 700;
	}
	.mdot {
		width: 4px;
		height: 4px;
		border-radius: 999px;
		background: transparent;
	}
	.mdot.has {
		background: var(--good);
	}
	/* no display here, .mfeed carries .mobile-only which sets it for both widths */
	.mfeed {
		flex-direction: column;
		gap: 4px;
	}
	.mdaygroup {
		margin-bottom: 20px;
	}
	.mdaylabel {
		font-size: 0.85rem;
		font-weight: 600;
		margin-bottom: 8px;
	}
	.mdaygroup .card + .card {
		margin-top: 14px;
	}

	@media (max-width: 560px) {
		.head {
			flex-direction: column;
			align-items: flex-start;
			gap: 6px;
		}
		.daychip {
			padding: 7px 12px;
			font-size: 0.8rem;
		}
	}
	@media (max-width: 700px) {
		.desktop-only {
			display: none;
		}
		.mobile-only {
			display: flex;
		}
		.mfeed {
			display: block;
		}
	}
	@media (max-width: 1100px) {
		.wrap {
			height: auto;
			min-height: 0;
			overflow: visible;
		}
		.feed {
			overflow-y: visible;
		}
	}
	@media (max-height: 760px) and (min-width: 1101px) {
		.wrap {
			height: auto;
			overflow: visible;
		}
		.feed {
			overflow-y: visible;
		}
	}
</style>
