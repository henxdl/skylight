<script lang="ts">
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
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

	// day picker jumps within one continuous feed, sticky headers and a jump sheet on phones instead of a chip strip
	function scrollToDay(key: string) {
		document.getElementById(`day-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
		jumpOpen = false;
	}
	let jumpOpen = $state(false);
	let jumpWrap = $state<HTMLDivElement | null>(null);
	$effect(() => {
		if (!jumpOpen) return;
		const away = (e: PointerEvent) => {
			if (!jumpWrap?.contains(e.target as Node)) jumpOpen = false;
		};
		document.addEventListener('pointerdown', away, true);
		return () => document.removeEventListener('pointerdown', away, true);
	});

	// rootMargin puts the trigger line near the top, so the active day changes as its header crosses it
	let activeKey = $state<string | null>(null);
	let feedEl = $state<HTMLDivElement | null>(null);
	$effect(() => {
		const el = feedEl;
		if (!el || groups.length === 0) return;
		activeKey = groups[0]!.key;
		const items = [...el.querySelectorAll<HTMLElement>('[data-day]')];
		if (!items.length) return;
		const obs = new IntersectionObserver(
			(entries) => {
				const top = entries
					.filter((e) => e.isIntersecting)
					.sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
				if (top) activeKey = (top.target as HTMLElement).dataset.day ?? null;
			},
			{ root: el, rootMargin: '0px 0px -70% 0px', threshold: 0 }
		);
		for (const it of items) obs.observe(it);
		return () => obs.disconnect();
	});
</script>

<svelte:head><title>Activity · Skylight</title></svelte:head>

<div class="wrap">
	<h1>Activity</h1>
	<p class="muted sub sub-desktop">
		New and changed grades, attendance and schedule since your last sync, with what each one did to
		that class's grade.
		{#if !app.remember}
			Changes are compared within this tab only. <a class="link" href="/app/settings"
				>Remember this device</a
			> to hear about changes between visits.
		{/if}
	</p>
	<p class="muted sub sub-mobile">
		Everything that changed since your last sync.
		{#if !app.remember}<a class="link" href="/app/settings">Remember this device</a> to compare
			across visits.{/if}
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
	{:else}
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

		<!-- one continuous feed, each day wrapped with an id/data-day the pickers jump to, sticky label on phones -->
		{#snippet feedAll()}
			{#each groups as g (g.key)}
				<div id="day-{g.key}" data-day={g.key} class="daygroup">
					<div class="muted daylabel">{g.label}</div>
					{@render daySection(g.sets)}
				</div>
			{/each}
		{/snippet}

		<!-- desktop: the timeline on the left only jumps the feed to a day, never swaps it -->
		<div class="desktop-only dlayout">
			<nav class="timeline" aria-label="Jump to day">
				{#each groups as g (g.key)}
					<button
						type="button"
						class="tlitem"
						class:on={activeKey === g.key}
						onclick={() => scrollToDay(g.key)}
					>
						<i class="tldot" aria-hidden="true"></i>
						<span class="tllabel">{g.label}</span>
						{#if hasNew(g)}<i class="tlnew" aria-label="Has new activity"></i>{/if}
					</button>
				{/each}
			</nav>
			<div class="dfeed stagger" bind:this={feedEl}>
				{@render feedAll()}
			</div>
		</div>

		<div class="mfeed mobile-only stagger">
			{@render feedAll()}
		</div>

		<!-- phone-only: on-demand jump instead of a permanent chip strip -->
		<div class="mobile-only jumpwrap" bind:this={jumpWrap}>
			<button
				type="button"
				class="jumpfab"
				aria-label="Jump to day"
				aria-expanded={jumpOpen}
				onclick={() => (jumpOpen = !jumpOpen)}
			>
				<Icon name="calendar" size={18} />
			</button>
			{#if jumpOpen}
				<div class="jumplist popup-surface" role="menu" transition:fade={{ duration: ms(140) }}>
					{#each groups as gd (gd.key)}
						<button type="button" role="menuitem" onclick={() => scrollToDay(gd.key)}>
							{gd.label}
							{#if hasNew(gd)}<i class="jumpdot" aria-hidden="true"></i>{/if}
						</button>
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</div>

<style>
	.sub {
		margin: 4px 0 16px;
		font-size: 0.85rem;
		max-width: 70ch;
	}
	/* two paragraphs, not one toggled with display:flex, which breaks text flow around the trailing link */
	.sub-mobile {
		display: none;
	}
	@media (max-width: 700px) {
		.sub-desktop {
			display: none;
		}
		.sub-mobile {
			display: block;
		}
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
	.empty {
		flex: none;
	}
	/* the one child of .wrap that grows, timeline and feed scroll independently inside it */
	.dlayout {
		display: grid;
		grid-template-columns: 190px minmax(0, 1fr);
		gap: 20px;
		flex: 1;
		min-height: 0;
	}
	.timeline {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-height: 0;
		overflow-y: auto;
		padding-right: 10px;
		border-right: 1px solid var(--border);
	}
	.tlitem {
		display: flex;
		align-items: center;
		gap: 9px;
		padding: 9px 10px;
		border: 0;
		border-radius: 8px;
		background: none;
		color: var(--text-2);
		font: inherit;
		font-size: 0.82rem;
		text-align: left;
		cursor: pointer;
		transition:
			color 0.2s ease,
			background-color 0.2s ease;
	}
	.tlitem:hover {
		color: var(--text);
		background: var(--surface-2);
	}
	.tlitem.on {
		color: var(--text);
		font-weight: 650;
	}
	.tldot {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--border);
		flex: none;
		transition:
			background-color 0.2s ease,
			transform 0.2s ease;
	}
	.tlitem.on .tldot {
		background: var(--accent);
		transform: scale(1.3);
	}
	.tllabel {
		flex: 1 1 auto;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.tlnew {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--good);
		flex: none;
	}
	/* structured rows don't need a narrow reading width, overflow-x:hidden pins it since overflow-y alone makes x compute to auto */
	.dfeed {
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-height: 0;
		overflow-y: auto;
		overflow-x: hidden;
		padding-right: 4px;
	}
	.daygroup {
		margin-bottom: 20px;
	}
	.daylabel {
		font-size: 0.85rem;
		font-weight: 600;
		margin-bottom: 8px;
	}
	.daygroup .card + .card {
		margin-top: 14px;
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

	/* no display here, .jumpwrap carries .mobile-only which sets it for both widths */
	.jumpwrap {
		position: fixed;
		right: 16px;
		bottom: 76px;
		z-index: 15;
	}
	.jumpfab {
		width: 44px;
		height: 44px;
		border-radius: 999px;
		display: grid;
		place-items: center;
		background: var(--surface);
		border: 1px solid var(--border);
		color: var(--text-2);
		box-shadow: var(--shadow);
		cursor: pointer;
	}
	.jumpfab[aria-expanded='true'] {
		color: var(--text);
		border-color: var(--text-3);
	}
	.jumplist {
		position: absolute;
		right: 0;
		bottom: calc(100% + 8px);
		width: 170px;
		max-height: 60vh;
		overflow-y: auto;
		padding: 6px;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.jumplist button {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 9px 10px;
		border-radius: 8px;
		border: 0;
		background: none;
		color: var(--text-2);
		font: inherit;
		font-size: 0.85rem;
		text-align: left;
		white-space: nowrap;
		cursor: pointer;
	}
	.jumplist button:hover {
		color: var(--text);
		background: var(--surface-2);
	}
	.jumpdot {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--good);
		flex: none;
	}
	/* no display here, .mfeed carries .mobile-only which sets it for both widths */
	.mfeed {
		flex-direction: column;
		gap: 4px;
	}
	/* opaque background since content scrolls underneath the pinned header */
	.mfeed .daylabel {
		position: sticky;
		top: 0;
		z-index: 2;
		background: var(--bg);
		padding: 10px 0;
		margin-bottom: 0;
	}

	@media (max-width: 560px) {
		.head {
			flex-direction: column;
			align-items: flex-start;
			gap: 6px;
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
		/* each event as its own bordered card, like the other mobile lists */
		section > ul > li {
			margin-bottom: 8px;
			padding: 12px;
			border-top: 0;
			border: 1px solid var(--border);
			border-radius: var(--radius);
			background: var(--surface-2);
		}
		section > ul > li:last-child {
			margin-bottom: 0;
		}
		section > ul > li.clickable {
			margin: 0 0 8px;
		}
	}
	@media (max-width: 1100px) {
		.wrap {
			height: auto;
			min-height: 0;
			overflow: visible;
		}
		.timeline,
		.dfeed {
			overflow-y: visible;
		}
	}
	@media (max-height: 760px) and (min-width: 1101px) {
		.wrap {
			height: auto;
			overflow: visible;
		}
		.timeline,
		.dfeed {
			overflow-y: visible;
		}
	}
</style>
