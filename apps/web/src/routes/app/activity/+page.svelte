<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { fade } from 'svelte/transition';
	import {
		DEFAULT_DISTRICT,
		briefEvent,
		buildHistory,
		codeMeaning,
		type AttendanceMark,
		type Brief,
		type ChangeEvent,
		type ReplyView
	} from '@skylight/core';
	import type { Snapshot } from '@sveltejs/kit';
	import { aimAttendance } from '$lib/attendanceTarget';
	import { gotoApp } from '$lib/navigate';
	import { openCourseSheet } from '$lib/components/ClassDetailSheet.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { gradeColor } from '$lib/color';
	import { ms } from '$lib/motion';
	import { isPeek } from '$lib/peek';
	import { layer } from '$lib/layers';
	import { app } from '$lib/state.svelte';
	import { loadReplies } from '$lib/feedbackReplies';
	import { dayLabel, districtDate, fmtPct, fmtPts, periodLabel } from '$lib/derive';

	// captured once at mount so "new" tags stay up for this visit even after markSeen runs
	const seenBefore = app.seenAt;
	// a swipe peek mounts this page beside the live one, it mustn't clear the badge or fetch
	const peek = isPeek();
	onMount(() => {
		if (!peek) app.markSeen();
	});

	// on a phone the feed fills the screen, but the page still ends ~10px past it, so a drag that started in the gap under the feed
	// scrolled the document and the feed sat still. lock the document while it fits and hand drags from that gap to the feed
	$effect(() => {
		if (peek) return;
		const root = document.documentElement;
		const prev = root.style.overflow;
		const prevOver = root.style.overscrollBehavior;
		let lastY: number | null = null;
		const phone = () => window.innerWidth <= 760 && window.innerHeight >= 552; // below the wrap's 420px floor the page has to scroll
		const sync = () => {
			root.style.overflow = phone() ? 'hidden' : prev;
			// iOS ignores overflow on the root for touch, this stops the rubber band pushing the whole page up
			root.style.overscrollBehavior = phone() ? 'none' : prevOver;
		};
		const feed = () => feedEl;
		// a vertical drag that starts anywhere but inside the feed (the gap under it, the nav, the header) moves the feed instead of the page
		let startX = 0;
		let vertical = false;
		const onStart = (e: TouchEvent) => {
			const f = feed();
			const t = e.touches[0];
			lastY = null;
			vertical = false;
			if (!f || !t || !phone() || e.touches.length !== 1) return;
			if ((e.target as Element | null)?.closest('.feed, [role="dialog"], .popup-surface, input, textarea')) return;
			lastY = t.clientY;
			startX = t.clientX;
		};
		const onMove = (e: TouchEvent) => {
			const t = e.touches[0];
			const f = feed();
			if (lastY === null || !t || !f) return;
			// sideways is the tab swipe's, wait until the direction is clear before taking it
			if (!vertical) {
				const dx = Math.abs(t.clientX - startX);
				const dy = Math.abs(t.clientY - lastY);
				if (dx < 8 && dy < 8) return;
				if (dx > dy) {
					lastY = null;
					return;
				}
				vertical = true;
			}
			f.scrollTop += lastY - t.clientY;
			lastY = t.clientY;
			if (e.cancelable) e.preventDefault();
		};
		const onEnd = () => {
			lastY = null;
		};
		sync();
		window.addEventListener('resize', sync);
		window.addEventListener('touchstart', onStart, { passive: true });
		window.addEventListener('touchmove', onMove, { passive: false });
		window.addEventListener('touchend', onEnd);
		window.addEventListener('touchcancel', onEnd);
		return () => {
			window.removeEventListener('resize', sync);
			window.removeEventListener('touchstart', onStart);
			window.removeEventListener('touchmove', onMove);
			window.removeEventListener('touchend', onEnd);
			window.removeEventListener('touchcancel', onEnd);
			root.style.overflow = prev;
			root.style.overscrollBehavior = prevOver;
		};
	});

	// feedback replies are server data, not snapshot history, so they're fetched apart and merged in by time
	let replies = $state<ReplyView[]>([]);
	onMount(() => {
		if (peek) return;
		app
			.load()
			.then(() => loadReplies())
			.then((r) => (replies = r))
			.catch(() => {});
	});

	interface Row {
		at: string;
		// district day the row sits under, history rows only have a date so this can't come from `at`
		day: string;
		set: (typeof app.activity)[number] | null;
		reply: ReplyView | null;
		// derived from skyward's records, not a sync we saw, so never "new"
		hist: boolean;
	}

	// older days load in batches so a year of records doesn't render at once
	const DAYS_AT_ONCE = 90;
	let shownDays = $state(DAYS_AT_ONCE);
	// first index of the batch just loaded, only those days rise in (staggered from the batch start, not from the top of the feed)
	let batchFrom = $state(Infinity);
	const loadMore = () => {
		batchFrom = shownDays;
		shownDays += DAYS_AT_ONCE;
	};
	const batchDelay = (i: number): string | undefined => (i >= batchFrom ? `${Math.min(i - batchFrom, 10) * 55}ms` : undefined);

	// back to this page puts the feed where it was, with the same days loaded
	let restoreTop: number | null = null;
	export const snapshot: Snapshot<{ top: number; shown: number }> = {
		capture: () => ({ top: feedEl?.scrollTop ?? 0, shown: shownDays }),
		restore: (v) => {
			shownDays = Math.max(DAYS_AT_ONCE, v.shown);
			restoreTop = v.top;
			void tick().then(() => {
				if (feedEl && restoreTop != null) feedEl.scrollTop = restoreTop;
				restoreTop = null;
			});
		}
	};

	// what skyward already knows from before we were watching, minus anything a stored set covers
	const history = $derived(app.snapshot ? buildHistory(app.snapshot, app.activity) : []);

	// newest first, this slots sync-sets, replies and skyward history into their day
	const allGroups = $derived.by(() => {
		const rows: Row[] = [
			...app.activity.map((set): Row => ({ at: set.at, day: districtDate(set.at), set, reply: null, hist: false })),
			...replies.map((reply): Row => {
				const at = new Date(reply.at).toISOString();
				return { at, day: districtDate(at), set: null, reply, hist: false };
			}),
			...history.map(
				(h): Row => ({
					at: '',
					day: h.date,
					set: { at: h.date, events: h.events, gpaBefore: null, gpaAfter: null },
					reply: null,
					hist: true
				})
			)
		].sort((a, b) =>
			a.day !== b.day ? (a.day < b.day ? 1 : -1) : a.hist !== b.hist ? (a.hist ? 1 : -1) : a.at < b.at ? 1 : a.at > b.at ? -1 : 0
		);
		const out: { key: string; label: string; sets: Row[] }[] = [];
		for (const row of rows) {
			const last = out.at(-1);
			if (last?.key === row.day) last.sets.push(row);
			else out.push({ key: row.day, label: dayLabel(row.day), sets: [row] });
		}
		return out;
	});
	const groups = $derived(allGroups.slice(0, shownDays));
	const hasMore = $derived(allGroups.length > shownDays);

	const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { timeStyle: 'short' });
	const fmtDay = (d: string) =>
		new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
	const meaning = (code: string) => codeMeaning(code, app.snapshot?.attendance?.legend ?? null, DEFAULT_DISTRICT);
	function markText(mk: AttendanceMark): string {
		const what = meaning(mk.type) ?? meaning(mk.code) ?? mk.code;
		const why = mk.reason ? (meaning(mk.reason) ?? mk.reason) : null;
		return `Period ${mk.period}: ${what}${why && why !== what ? ` (${why})` : ''}`;
	}
	const isNew = (at: string) => at > seenBefore;
	const hasNew = (g: (typeof groups)[number]) =>
		g.sets.some((s) => (s.reply ? !s.reply.seen : !s.hist && isNew(s.at)));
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

	// the sentence embeds scores ("18/20 on Quiz 3"), so split around the item name (may hold digits) and blur only the numeric runs
	function lineParts(line: string, name: string | undefined): { t: string; n: boolean }[] {
		const seg = (str: string) =>
			str
				.split(/(\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?)/)
				.map((t, i) => ({ t, n: i % 2 === 1 }))
				.filter((p) => p.t);
		// several items: the sentence is only a count ("3 new grades"), nothing to hide
		const at = name ? line.indexOf(name) : -1;
		if (!name || at < 0) return [{ t: line, n: false }];
		return [...seg(line.slice(0, at)), { t: name, n: false }, ...seg(line.slice(at + name.length))];
	}

	const moved = (b: { before: number | null; after: number | null }) =>
		b.before != null && b.after != null;

	// grade or missing-count change points at a real course, open grades on that period and highlight the changed rows
	const opensCourse = (e: ChangeEvent): e is Extract<ChangeEvent, { type: 'grade' | 'missing' | 'exam' }> =>
		e.type === 'grade' || e.type === 'missing' || e.type === 'exam';

	const opensPage = (e: ChangeEvent): boolean => opensCourse(e) || e.type === 'attendance' || e.type === 'message';
	const hrefOf = (e: ChangeEvent): string =>
		e.type === 'message' ? '/app/inbox' : e.type === 'attendance' ? '/app/attendance' : opensCourse(e) ? `/app/courses/${e.courseId}` : '/app';

	const gradeLab = (e: ChangeEvent): string =>
		e.type === 'exam' ? periodLabel(`S${e.period.slice(2)}`) : e.type !== 'grade' ? '' : e.finalBefore != null || e.finalAfter != null ? periodLabel('FIN') : periodLabel(e.period);

	async function goToEvent(e: ChangeEvent) {
		if (e.type === 'message') {
			await gotoApp(location.hostname, '/app/inbox');
			return;
		}
		if (e.type === 'attendance') {
			aimAttendance(e.days.map((d) => d.id));
			await gotoApp(location.hostname, '/app/attendance');
			return;
		}
		if (!opensCourse(e)) return;
		await gotoApp(location.hostname, '/app/grades');
		openCourseSheet(
			e.courseId,
			e.type === 'grade'
				? { period: e.period, assignmentIds: e.items.map((it) => it.id) }
				: undefined
		);
	}
	function onEventClick(ev: MouseEvent, e: ChangeEvent) {
		if (
			!opensPage(e) ||
			ev.defaultPrevented ||
			ev.button !== 0 ||
			ev.metaKey ||
			ev.ctrlKey ||
			ev.shiftKey ||
			ev.altKey
		)
			return;
		ev.preventDefault();
		void goToEvent(e);
	}

	// damped spring from rest, overshoots the target a little and settles back (about 5% of the distance)
	const spring = (t: number): number => 1 - Math.exp(-6.5 * t) * (Math.cos(7 * t) + (6.5 / 7) * Math.sin(7 * t));
	const easeOut = (t: number): number => (1 - (1 + 9 * t) * Math.exp(-9 * t)) / (1 - 10 * Math.exp(-9));
	const OVERSHOOT = 0.054; // spring's peak past 1, at t = pi / 7
	let glideId = 0;
	let lift: Animation | undefined;
	function glideTo(el: HTMLElement, sc: HTMLElement) {
		const from = sc.scrollTop;
		const box = el.getBoundingClientRect();
		// a day that fits sits in the middle of the feed, one taller than the view starts at the top (under the sticky date on a phone)
		const gap = box.height < sc.clientHeight ? (sc.clientHeight - box.height) / 2 : parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
		const want = from + box.top - sc.getBoundingClientRect().top - gap;
		const max = sc.scrollHeight - sc.clientHeight;
		const to = Math.max(0, Math.min(want, max));
		const d = to - from;
		const dur = ms(1000);
		const id = ++glideId;
		if (!dur || Math.abs(d) < 1) {
			sc.scrollTop = to;
			return;
		}
		// long jumps would swing hundreds of px past, so the overshoot is capped
		const over = Math.min(40, OVERSHOOT * Math.abs(d));
		// scrollTop clamps at either end, an overshoot past it would stop dead there and dip back
		const room = d > 0 ? max - to : to;
		const cap = Math.min(over, room) / (OVERSHOOT * Math.abs(d));
		const curve = room < over / 2 ? easeOut : spring;
		const t0 = performance.now();
		let crossed = false;
		const stop = () => {
			glideId++;
		};
		const done = () => {
			sc.removeEventListener('wheel', stop);
			sc.removeEventListener('touchstart', stop);
		};
		sc.addEventListener('wheel', stop, { once: true, passive: true });
		sc.addEventListener('touchstart', stop, { once: true, passive: true });
		const step = (now: number) => {
			if (id !== glideId) return done();
			// a frame timestamp can predate t0, and a negative t kicked the first frame backwards
			const t = Math.max(0, Math.min(1, (now - t0) / dur));
			let k = curve(t) - 1;
			if (k >= 0) crossed = true;
			if (crossed) k *= cap;
			sc.scrollTop = t >= 1 ? to : to + d * k;
			if (t < 1) requestAnimationFrame(step);
			else done();
		};
		requestAnimationFrame(step);
	}
	let findDate = $state('');
	let findNear = $state<string | null>(null);
	let findH = $state(0);
	async function findDay(v: string) {
		findDate = v;
		findNear = null;
		if (!v) return;
		// newest first, so the first day on or before the pick is the closest earlier one with activity
		const i = allGroups.findIndex((g) => g.key <= v);
		const at = i >= 0 ? i : allGroups.length - 1;
		const g = allGroups[at];
		if (!g) return;
		if (g.key !== v) findNear = g.label;
		if (at >= shownDays) {
			batchFrom = shownDays;
			shownDays = at + 1;
			await tick();
		}
		scrollToDay(g.key);
	}

	// day picker jumps within one continuous feed, side timeline on desktop, sticky date header + jump sheet on a phone
	function scrollToDay(key: string) {
		const sc = feedEl;
		const el = document.getElementById(`day-${key}`);
		if (el && sc) glideTo(el, sc);
		else el?.scrollIntoView({ block: 'start' });
		// animate() instead of a class, dropping a class would hand .stagger's rise back to the day and replay it
		// lifts off the page, holds for a beat, settles back, starts once the glide has first reached the day
		lift?.cancel();
		lift = el?.animate(
			[
				{ transform: 'translate3d(0, 0, 0)', easing: 'cubic-bezier(0.3, 0, 0.2, 1)' },
				{ transform: 'translate3d(0, -10px, 0)', offset: 0.38 },
				{ transform: 'translate3d(0, -10px, 0)', offset: 0.6, easing: 'cubic-bezier(0.5, 0, 0.7, 1)' },
				{ transform: 'translate3d(0, 0, 0)' }
			],
			{ delay: ms(420), duration: ms(900) }
		);
		jumpOpen = false;
		// a day that's already in view (or at the end of the feed) can't scroll, so the click still has to land somewhere
		activeKey = key;
		pinned = true;
		clearTimeout(pinTimer);
		pinTimer = setTimeout(() => {
			pinned = false;
		}, 1350);
	}
	// the scroll observer would pull the highlight back to the top-most day mid-scroll, hold it for the jump
	let pinned = false;
	let pinTimer: ReturnType<typeof setTimeout> | undefined;
	let jumpOpen = $state(false);
	let jumpWrap = $state<HTMLDivElement | null>(null);
	$effect(() => {
		if (jumpOpen) return layer(() => (jumpOpen = false));
	});
	$effect(() => {
		if (!jumpOpen) return;
		const away = (e: PointerEvent) => {
			if (!jumpWrap?.contains(e.target as Node)) jumpOpen = false;
		};
		document.addEventListener('pointerdown', away, true);
		return () => document.removeEventListener('pointerdown', away, true);
	});

	// timeline tracks the day section in view, rootMargin pulls the trigger line near the top so it flips as that day's header crosses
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
				if (top && !pinned) activeKey = (top.target as HTMLElement).dataset.day ?? null;
			},
			{ root: el, rootMargin: '0px 0px -70% 0px', threshold: 0 }
		);
		for (const it of items) obs.observe(it);
		return () => obs.disconnect();
	});

	// top and bottom scroll cues, the feed scrolls inside a fixed-height .wrap so read its scroll, not window.scrollY
	let scrolledPastTop = $state(false);
	let pageOverflowing = $state(false);
	$effect(() => {
		void groups;
		const el = feedEl;
		if (!el) return;
		const check = () => {
			scrolledPastTop = el.scrollTop > 16;
			pageOverflowing =
				el.scrollHeight > el.clientHeight + 1 && el.scrollTop + el.clientHeight < el.scrollHeight - 1;
		};
		check();
		el.addEventListener('scroll', check, { passive: true });
		window.addEventListener('resize', check);
		const ro = new ResizeObserver(check);
		ro.observe(el);
		return () => {
			el.removeEventListener('scroll', check);
			window.removeEventListener('resize', check);
			ro.disconnect();
		};
	});

	// same cues for the day timeline, which scrolls on its own when there are many days
	let tlEl = $state<HTMLElement | null>(null);
	let tlPastTop = $state(false);
	let tlOverflowing = $state(false);
	$effect(() => {
		void groups;
		const el = tlEl;
		if (!el) return;
		const check = () => {
			tlPastTop = el.scrollTop > 16;
			tlOverflowing =
				el.scrollHeight > el.clientHeight + 1 && el.scrollTop + el.clientHeight < el.scrollHeight - 1;
		};
		check();
		el.addEventListener('scroll', check, { passive: true });
		const ro = new ResizeObserver(check);
		ro.observe(el);
		return () => {
			el.removeEventListener('scroll', check);
			ro.disconnect();
		};
	});
</script>

<svelte:head><title>Activity · Skylight</title></svelte:head>

<div class="wrap">
	<div class="pghead" class:stuck={scrolledPastTop}>
		<h1>Activity</h1>
	</div>

	{#if allGroups.length === 0}
		<div class="card empty">
			<p class="muted">Nothing yet. Graded work and absences from Skyward show up here, along with changes Skylight notices later.</p>
		</div>
	{:else}
		{#snippet eventBody(e: ChangeEvent, b: Brief, multi: boolean)}
			<div class="head">
				<div class="t">
					<strong
						>{#if e.type === 'message'}<span class="ico"><Icon name="message" size={14} /></span>{/if}{b.title}</strong
					>
					{#if e.type === 'grade'}<span class="line"
							>{#each lineParts(multi ? `${e.items.length} grades` : b.line, e.items.length === 1 ? e.items[0]?.name : undefined) as p, k (k)}{#if p.n}<span
										class="gv">{p.t}</span
									>{:else}{p.t}{/if}{/each}</span
						>{:else if e.type === 'exam'}<span class="line"
							>{#each lineParts(b.line, `Semester ${e.period.slice(2)} exam`) as p, k (k)}{#if p.n}<span class="gv">{p.t}</span>{:else}{p.t}{/if}{/each}</span
						>{:else if e.type === 'missing' || e.type === 'message'}<span class="line">{b.line}</span>{/if}
				</div>
				{#if moved(b)}
					<span class="move num">
						<span class="mlab faint">{gradeLab(e)}</span>
						<span class="faint gv">{fmtPct(b.before)}</span>
						<Icon name="arrow" size={14} />
						<b class="gv" style:color={gradeColor(b.after)}>{fmtPct(b.after)}</b>
						<em class="chip gv" class:up={(b.delta ?? 0) > 0.004} class:down={(b.delta ?? 0) < -0.004}
							>{signed(b.before, b.after)}</em
						>
					</span>
				{/if}
			</div>

			{#if e.type === 'grade'}
				<ul class="items">
					{#each e.items as it, j (j)}
						{@const gone = it.kind === 'removed' || it.kind === 'ungraded'}
						<li>
							<span class="nm">{it.name} <span class="faint">· {it.category}</span></span>
							{#if gone}
								<span class="num"
									><span class="faint">{it.kind === 'removed' ? 'Removed' : 'No longer graded'}</span>
									<s class="gv faint">{fmtPts(it.earned)}/{fmtPts(it.possible)}</s></span
								>
							{:else}
								<span class="num gv" style:color={gradeColor((it.earned / it.possible) * 100)}>
									{#if it.previous}{fmtPts(it.previous.earned)}/{fmtPts(it.previous.possible)} →
									{/if}{fmtPts(it.earned)}/{fmtPts(it.possible)}
								</span>
							{/if}
						</li>
					{/each}
				</ul>
				{#if e.finalAfter != null && e.before != null && e.after != null}
					<p class="foot num">
						{periodLabel(e.period)}
						<span class="gv">{fmtPct(e.before, 2)} → {fmtPct(e.after, 2)}</span>
						<span class="gv" style:color={tone(e.before, e.after)}>({signed(e.before, e.after)})</span>
					</p>
				{/if}
			{:else if e.type === 'attendance'}
				<ul class="items">
					{#each e.days as d (d.id)}<li>
							<span class="nm">{fmtDay(d.date)}</span><span>{d.marks.map(markText).join(', ') || 'Recorded'}</span>
						</li>{/each}
				</ul>
			{:else if e.type === 'message' && e.messages.length > 1}
				<ul class="items">
					{#each e.messages as m (m.id)}<li>
							<span class="nm">{m.subject} <span class="faint">· {m.from}</span></span>
						</li>{/each}
				</ul>
			{:else if e.type === 'schedule'}
				<ul class="items">
					{#each e.added as a (a)}<li><span class="nm">+ {a}</span></li>{/each}
					{#each e.removed as r (r)}<li><span class="nm">− {r}</span></li>{/each}
				</ul>
			{/if}
		{/snippet}

		{#snippet daySection(sets: Row[])}
			{#each sets as row (row.reply ? `r${row.reply.id}` : row.hist ? `h${row.day}` : row.at)}
				{#if row.reply}
					<section class="card" class:new={!row.reply.seen}>
						<header>
							<h3>
								{timeOf(row.at)}{#if !row.reply.seen}<i class="newdot" aria-hidden="true"></i><span class="vh">, new</span>{/if}
							</h3>
						</header>
						<div class="reply">
							<strong>The Skylight team has responded to your feedback</strong>
							<div class="rblk">
								<span class="rlab faint">Your feedback</span>
								<p class="rquote faint">{row.reply.message}</p>
							</div>
							<div class="rblk resp">
								<span class="rlab faint">Response</span>
								<p class="rbody">{row.reply.reply}</p>
								<p class="rsign faint">The Skylight team</p>
							</div>
						</div>
					</section>
				{:else if row.set}
				{@const set = row.set}
				{@const fresh = !row.hist && isNew(set.at)}
				<section class="card" class:new={fresh} class:incog={app.incognito} class:dcon={app.decoys !== false}>
					<header>
						<h3>
							{#if row.hist}<span class="faint">From Skyward</span>{:else}{timeOf(set.at)}{#if fresh}<i class="newdot" aria-hidden="true"></i><span class="vh">, new</span>{/if}{/if}
						</h3>
						{#if !app.hideGpa && set.gpaBefore != null && set.gpaAfter != null && Math.abs(set.gpaAfter - set.gpaBefore) >= 0.0005}
							<span class="num small" style:color={tone(set.gpaBefore, set.gpaAfter)}
								><span class="gv gw">GPA</span> <span class="gv"
									>{set.gpaBefore.toFixed(2)} → {set.gpaAfter.toFixed(2)}</span
								></span
							>
						{/if}
					</header>

					<ul>
						{#each set.events as e, i (i)}
							{@const b = briefEvent(e)}
								{@const multi = row.hist && e.type === 'grade' && e.items.length > 1}
							{@const clickable = opensPage(e)}
							<li>
								{#if clickable}
									<a class="row" href={hrefOf(e)} data-sheet-link onclick={(ev) => onEventClick(ev, e)}>{@render eventBody(e, b, multi)}</a>
								{:else}
									{@render eventBody(e, b, multi)}
								{/if}
							</li>
						{/each}
					</ul>
				</section>
				{/if}
			{/each}
		{/snippet}

		{#snippet daySearch(measure = false)}
			<div class="dfind" bind:clientHeight={() => findH, (h) => { if (measure) findH = h; }}>
				<input type="date" aria-label="Go to date" value={findDate} min={allGroups.at(-1)?.key} max={allGroups[0]?.key} oninput={(e) => findDay(e.currentTarget.value)} />
				{#if findNear}<span class="faint small dnear" transition:fade={{ duration: ms(140) }}>Nothing that day, showing {findNear}</span>{/if}
			</div>
		{/snippet}

		<!-- the label sticks on a phone (css below) so it shows which day you're on -->
		<div class="dlayout">
			<nav style:--dfh="{findH}px" class="timeline edges desktop-only" class:fdt={tlPastTop} class:fdb={tlOverflowing} aria-label="Jump to day" bind:this={tlEl}>
				{@render daySearch(true)}
				<i class="fade top pgfade" class:on={tlPastTop} aria-hidden="true"></i>
				{#each groups as g, gi (g.key)}
					<button
						type="button"
						class="tlitem"
						class:tlin={gi >= batchFrom}
						style:animation-delay={batchDelay(gi)}
						class:on={activeKey === g.key}
						onclick={() => scrollToDay(g.key)}
					>
						<i class="tldot" aria-hidden="true"></i>
						<span class="tllabel">{g.label}</span>
						{#if hasNew(g)}<i class="tlnew" aria-hidden="true"></i><span class="vh">, new</span>{/if}
					</button>
				{/each}
				<i class="fade bottom pgfade" class:on={tlOverflowing} aria-hidden="true"></i>
			</nav>
			<div class="feed stagger edges" class:fdt={scrolledPastTop} class:fdb={pageOverflowing} bind:this={feedEl}>
				<i class="fade top pgfade" class:on={scrolledPastTop} aria-hidden="true"></i>
				{#each groups as g, gi (g.key)}
					<div id="day-{g.key}" data-day={g.key} class="daygroup" style:animation-delay={batchDelay(gi)}>
						<h2 class="muted daylabel">{g.label}</h2>
						{@render daySection(g.sets)}
					</div>
				{/each}
				{#if hasMore}<button type="button" class="older" onclick={loadMore}
						><span>Load more</span><span class="left faint">{allGroups.length - shownDays} more {allGroups.length - shownDays === 1 ? 'day' : 'days'}</span><Icon name="arrow" size={15} /></button
					>{/if}
				{#if !hasMore && groups.length}<p class="endnote faint">Nothing older than this.</p>{/if}
				<i class="fade bottom pgfade" class:on={pageOverflowing} aria-hidden="true"></i>
			</div>
		</div>

		<!-- phone-only: on-demand jump control -->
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
				<div class="jumplist popup-surface" id="jumplist" transition:fade={{ duration: ms(140) }}>
					{@render daySearch()}
					{#each groups as gd (gd.key)}
						<button type="button" onclick={() => scrollToDay(gd.key)}>
							{gd.label}
							{#if hasNew(gd)}<i class="jumpdot" aria-hidden="true"></i><span class="vh">, new</span>{/if}
						</button>
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</div>

<style>
	.empty {
		max-width: 560px;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.empty p {
		margin: 0;
	}
	/* fixed to the viewport minus shell/page padding so .feed scrolls on its own, same as the dashboard and grades table */
	.wrap {
		position: relative;
		display: flex;
		flex-direction: column;
		/* main no longer pads under this page, so it grows by that padding */
		height: max(calc(100dvh - 38px), 420px);
		min-height: 0;
		/* clip, not hidden: hidden makes .wrap a scroll container and the sticky header would stick to it */
		overflow: clip;
	}
	/* frozen when a short viewport lets the page scroll, top is its resting y (shell + main padding), shadow paints the strip above */
	.pghead {
		position: sticky;
		top: 22px;
		box-shadow: 0 -22px 0 var(--bg);
		background: var(--bg);
		z-index: 5;
		flex: none;
		padding-bottom: 16px;
	}
	/* hairline under the frozen header, only once the feed has scrolled */
	.pghead::after {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		height: 1px;
		background: var(--border);
		opacity: 0;
		transition: opacity 0.2s ease;
	}
	.pghead.stuck::after {
		opacity: 1;
	}
	.empty {
		flex: none;
	}
	@media (max-width: 760px) {
		.pghead {
			top: 18px;
			box-shadow: 0 -18px 0 var(--bg);
		}
	}
	/* the one direct child of .wrap allowed to grow, timeline and feed scroll independently inside it */
	.dlayout {
		display: grid;
		grid-template-columns: 220px minmax(0, 1fr);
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
		/* no scrollbar, the fades above and below say there's more */
		scrollbar-width: none;
		padding-right: 10px;
		border-right: 1px solid var(--border);
	}
	/* sticks over the day list so the search stays reachable after scrolling the timeline */
	.dfind { position: sticky; top: 0; z-index: 2; display: flex; flex-direction: column; gap: 4px; padding: 0 0 8px; background: var(--bg); }
	.jumplist .dfind { background: inherit; padding: 4px 4px 8px; }
	.dfind input {
		width: 100%;
		box-sizing: border-box;
		padding: 7px 10px;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: var(--surface);
		color: var(--text);
		font: inherit;
		font-size: var(--fs-sm);
		transition: border-color 0.2s ease;
	}
	.dnear { padding: 0 2px; }
	.timeline::-webkit-scrollbar {
		display: none;
	}
	.tlitem {
		position: relative;
		display: flex;
		align-items: center;
		gap: 9px;
		padding: 9px 10px;
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--text-2);
		font: inherit;
		font-size: var(--fs-sm);
		text-align: left;
		cursor: pointer;
		transition:
			color 0.2s ease,
			background-color 0.2s ease;
	}
	.tlitem:hover {
		color: var(--text);
	}
	/* only the label moves, the dots stay on the line that joins them */
	.tlitem:hover .tllabel,
	.tlitem:focus-visible .tllabel {
		transform: translateX(5px);
		background-size: 100% 1px;
	}
	.tlitem:hover .tldot {
		transform: scale(1.5);
	}
	.tlitem.on {
		color: var(--text);
		font-weight: 650;
	}
	/* joins the dot centres (10px padding + 3px), reaches 2px past the item to span the nav gap */
	.tlitem::before {
		content: '';
		position: absolute;
		left: 12px;
		width: 1px;
		top: 0;
		bottom: -2px;
		background: var(--border);
	}
	.tlitem:first-of-type::before {
		top: 50%;
	}
	.tlitem:last-of-type::before {
		bottom: 50%;
	}
	.tlitem:first-of-type:last-of-type::before {
		display: none;
	}
	.tldot {
		position: relative;
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--text-3);
		flex: none;
		transition:
			background-color 0.2s ease,
			transform 0.2s ease;
	}
	.tlitem.on .tldot {
		background: var(--accent);
		transform: scale(1.3);
	}
	/* underline is a gradient drawn in from the left, so it hugs the text instead of the stretched label box */
	.tllabel {
		flex: 0 1 auto;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		background: linear-gradient(currentColor, currentColor) 0 100% / 0 1px no-repeat;
		transition:
			transform 0.35s cubic-bezier(0.3, 1.4, 0.5, 1),
			background-size 0.3s cubic-bezier(0.2, 0.7, 0.2, 1);
	}
	.tlnew {
		margin-left: auto;
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--good);
		flex: none;
	}
	/* structured rows, not prose, so no narrow reading width like .sub */
	/* overflow-x:hidden with overflow-y:auto is deliberate, a lone non-visible axis makes the other compute to auto and draws a stray scrollbar */
	.feed {
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-height: 0;
		overflow-y: auto;
		overflow-x: hidden;
		padding-right: 4px;
	}
	/* zero-height sticky anchors in the feed's scrollport, the gradients hang off them */
	.fade {
		position: sticky;
		display: block;
		height: 0;
		z-index: 4;
		pointer-events: none;
		opacity: 0;
		animation: none; /* .stagger's rise would pin opacity at 1 on its direct children */
		transition: opacity 0.2s ease;
	}
	.fade.on {
		opacity: 1;
	}
	.fade::before {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
	}
	.fade.top {
		top: 0;
	}
	/* cancels the desktop feed's flex gap so the anchors add no height */
	@media (min-width: 761px) {
		.feed .fade.top { margin-bottom: -4px; }
		.feed .fade.bottom { margin-top: -4px; }
	}
	/* starts under the sticky date search, not over it */
	.timeline .fade.top {
		top: var(--dfh, 0px);
		margin-bottom: -2px;
	}
	.timeline { --fd-a: var(--dfh, 0px); }
	.timeline .fade.bottom {
		margin-top: -2px;
	}
	.fade.top::before {
		top: 0;
		height: 28px;
		background: linear-gradient(to bottom, var(--bg), transparent);
	}
	.fade.bottom {
		bottom: 0;
	}
	.fade.bottom::before {
		bottom: 0;
		height: 36px;
		background: linear-gradient(to bottom, transparent, var(--bg));
	}
	/* dopamine mode masks the scrollers' edges instead (.edges in app.css), same sizes and offset as the overlays */
	.timeline, .feed { --fd-bh: 36px; }
	.daygroup {
		margin-bottom: 20px;
	}
	/* every day is its own stagger step, so the shared one ran past a second and the tab felt slow next to the others */
	.feed.stagger > .daygroup { animation-duration: 0.4s; animation-delay: 80ms; }
	.feed.stagger > .daygroup:nth-child(2) { animation-delay: 0ms; }
	.feed.stagger > .daygroup:nth-child(3) { animation-delay: 40ms; }
	/* the fade sits at the feed's edge, a gap under the last day would hold the content off it */
	.daygroup:last-of-type {
		margin-bottom: 0;
	}
	.daylabel {
		font-size: var(--fs-sm);
		font-weight: 600;
		margin: 0 0 8px;
	}
	.daygroup .card + .card {
		margin-top: 14px;
	}
	/* unread is the tag and a faint tint, a heavier border read as a stray outline */
	section.new {
		background: color-mix(in srgb, var(--text) 4%, var(--surface));
	}
	header {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		margin-bottom: 8px;
	}
	h3 {
		font-size: var(--fs-base);
		margin: 0;
	}
	.reply {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.rbody {
		margin: 0;
		font-size: var(--fs-base);
		color: var(--text-2);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.rblk { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--radius-md); }
	/* the response sits on the raised surface, the original recedes */
	.rblk.resp { background: var(--surface-2); }
	.rlab { font-size: var(--fs-sm); letter-spacing: 0.02em; }
	.rsign { margin: 2px 0 0; font-size: var(--fs-sm); }
	.rquote {
		margin: 0;
		font-size: var(--fs-sm);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.small {
		font-size: var(--fs-sm);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	section > ul > li {
		padding: 12px 0;
	}
	/* a line only between events, none under the header */
	section > ul > li + li {
		border-top: 1px solid var(--border);
	}
	/* the card already pads its bottom edge */
	@media (min-width: 761px) {
		section > ul > li:last-child { padding-bottom: 0; }
	}
	.row { display: block; color: inherit; text-decoration: none; border-radius: var(--radius-sm); }
	.row:focus-visible {
		outline: 2px solid var(--text-3);
		outline-offset: 2px;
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
		font-size: var(--fs-base);
	}
	.ico { display: inline-flex; vertical-align: -2px; margin-right: 6px; color: var(--text-2); }
	.move {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		white-space: nowrap;
		flex: none;
	}
	.mlab { font-size: var(--fs-sm); }
	.move b {
		font-weight: 650;
	}
	.chip {
		font-style: normal;
		font-size: var(--fs-sm);
		font-weight: 650;
		color: var(--text-2);
		font-variant-numeric: tabular-nums;
	}
	.chip.up {
		color: var(--good);
	}
	.chip.down {
		color: var(--bad);
	}

	.items {
		margin: 8px 0 0;
	}
	.items li {
		display: flex;
		gap: 8px;
		justify-content: space-between;
		padding: 3px 0;
		font-size: var(--fs-base);
		color: var(--text-2);
	}
	.items .nm {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.foot {
		margin: 6px 0 0;
		font-size: var(--fs-sm);
		color: var(--text-3);
	}
	/* incognito: only grade values blur, a card reveals on hover, focus or press */
	/* real text goes transparent and a fixed "99" in the 99% colour sits under the blur */
	/* transitions follow the state being entered: revealing waits a beat so sweeping the pointer down the feed doesn't flash every card,
	   hiding starts at once. the decoy is always there in incognito and only fades, adding and removing it snapped on enter and leave */
	.gv {
		transition:
			filter 0.32s cubic-bezier(0.2, 0.7, 0.2, 1) 90ms,
			color 0.24s ease 90ms,
			background-color 0.24s ease 90ms;
	}
	.card.incog .gv {
		position: relative;
		filter: blur(0);
	}
	.card.incog .gv::after {
		content: '99.8';
		position: absolute;
		left: 0;
		right: 0;
		top: 50%;
		transform: translateY(-50%);
		line-height: 1;
		text-align: center;
		color: hsl(129 var(--grade-s, 60%) var(--grade-l, 42%));
		opacity: 0;
		/* gone while the blur is still heavy, so the two numbers never sit sharp on top of each other */
		transition: opacity 0.16s ease 90ms;
	}
	/* the word's colour gives the direction away */
	.card.incog .gv.gw::after {
		content: 'GPA';
	}
	.card.incog:not(:hover):not(:focus-within):not(:active) .gv {
		filter: blur(7px);
		transition:
			filter 0.36s cubic-bezier(0.2, 0.7, 0.2, 1),
			color 0.2s ease 0.06s,
			background-color 0.24s ease;
	}
	.card.dcon.incog:not(:hover):not(:focus-within):not(:active) .gv { color: transparent !important; }
	/* the up/down tint would give the direction away through the blur */
	/* fades back in once the blur has built up */
	.card.dcon.incog:not(:hover):not(:focus-within):not(:active) .gv::after {
		opacity: 1;
		transition: opacity 0.22s ease 0.1s;
	}
	/* the incognito toggle's wave does the animating, see IncognitoToggle.svelte */
	:global(html.incog-wave) .gv,
	:global(html.incog-wave) .gv::after {
		transition: none !important;
	}
	:global(:root[data-motion='reduce']) .gv,
	:global(:root[data-motion='reduce']) .gv::after {
		transition: none !important;
	}
	.tlin { animation: rise 0.55s cubic-bezier(0.2, 0.7, 0.2, 1) both; }
	.endnote { margin: 22px 0 0; text-align: center; font-size: var(--fs-sm); }
	.older {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 10px;
		width: 100%;
		margin: 6px 0 0;
		padding: 12px 18px;
		border: 1px dashed var(--border);
		border-radius: var(--radius);
		background: transparent;
		color: var(--text-2);
		font: inherit;
		font-size: var(--fs-base);
		font-weight: 500;
		cursor: pointer;
		transition: color 0.2s ease, background-color 0.2s ease, border-color 0.2s ease, transform 0.2s ease;
	}
	.older .left { font-size: var(--fs-sm); font-weight: 400; }
	.older :global(svg) { transform: rotate(90deg); transition: transform 0.35s cubic-bezier(0.3, 1.4, 0.5, 1); }
	.older:hover { color: var(--text); background: var(--surface); border-style: solid; border-color: var(--text-3); }
	.older:hover :global(svg) { transform: rotate(90deg) translateX(3px); }
	.older:active { transform: scale(0.99); }
	.older:focus-visible { outline: 2px solid var(--text-3); outline-offset: 2px; }
	.newdot {
		display: inline-block;
		width: 7px;
		height: 7px;
		margin-left: 8px;
		border-radius: 50%;
		background: var(--good);
		vertical-align: 1px;
	}
	.vh {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	.mobile-only {
		display: none;
	}

	/* no display here, .jumpwrap has .mobile-only, redeclaring it would win by source order and defeat the toggle */
	/* not fixed, a tab slide transforms the page and fixed boxes re-anchor to it mid slide */
	.jumpwrap {
		position: absolute;
		right: 0;
		bottom: 2px;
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
		min-height: 44px;
		padding: 9px 10px;
		border-radius: var(--radius-sm);
		border: 0;
		background: none;
		color: var(--text-2);
		font: inherit;
		font-size: var(--fs-sm);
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

	@media (max-width: 560px) {
		.head {
			flex-direction: column;
			align-items: flex-start;
			gap: 6px;
		}
	}
	@media (max-width: 760px) {
		.desktop-only {
			display: none;
		}
		.mobile-only {
			display: flex;
		}
		.dlayout {
			display: flex;
			flex-direction: column;
		}
		.feed {
			display: block;
			flex: 1;
			padding-right: 0;
			/* a flick at the end of the feed shouldn't hand the scroll to the page */
			overscroll-behavior: contain;
			--fd-a: 38px;
		}
		/* needs its own opaque bg since content scrolls under it once pinned */
		.feed .daylabel {
			position: sticky;
			top: 0;
			z-index: 2;
			background: var(--bg);
			padding: 10px 0;
			margin-bottom: 0;
		}
		/* below the sticky day label, which paints its own opaque bg */
		.feed .fade.top::before {
			top: 38px;
		}
		/* bordered/padded card per event instead of a hairline row, like the other mobile lists */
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
	}
	/* title stays put, only the feed scrolls, shell/main padding shrink with the viewport (see +layout.svelte, bottom nav adds 84px) */
	@media (max-width: 1024px) {
		.wrap {
			height: max(calc(100dvh - 28px), 420px);
		}
	}
	@media (max-width: 760px) {
		.wrap {
			height: max(calc(100dvh - 100px), 420px);
		}
	}
</style>
