<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	// a tap is what marks a message read on skyward, nothing else may
	import { onMount, tick } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { MediaQuery } from 'svelte/reactivity';
	import { fade, type TransitionConfig } from 'svelte/transition';
	import type { MessageDetail, SkywardMessage } from '@skylight/core';
	import Icon from '$lib/components/Icon.svelte';
	import InboxReader from '$lib/components/InboxReader.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { isoToday } from '$lib/derive';
	import { InboxSignedOut, cachedList, cachedMessage, isFresh, loadRows, openMessage } from '$lib/inbox';
	import { bezier } from '$lib/marketing/phonePose';
	import { ms } from '$lib/motion';
	import { gotoApp } from '$lib/navigate';
	import { isPeek } from '$lib/peek';
	import { scrollCues } from '$lib/scrollCues.svelte';
	import { layer } from '$lib/layers';
	import { ApiError, app, errText } from '$lib/state.svelte';

	const PUSH = bezier(0.32, 0.72, 0, 1);
	const RAPID_MS = 220;
	// share of the row the list takes until it's dragged, the reader's text stops at 65ch anyway
	const LIST_SHARE = 0.48;
	const MIN_LIST = 280;
	const MIN_READER = 380;
	const GUTTER = 14;
	const STEP = 16;
	const W_KEY = 'skylight:inbox-list-w';

	function savedW(): number | null {
		try {
			return Number(localStorage.getItem(W_KEY)) || null;
		} catch {
			return null;
		}
	}

	function saveW() {
		try {
			if (listW != null) localStorage.setItem(W_KEY, String(listW));
		} catch {
			/* blocked or full, the width still holds for this page load */
		}
	}

	const phone = new MediaQuery('(max-width: 760px)', false);
	const peek = isPeek();

	let live = $state<SkywardMessage[] | null>(null);
	let next = $state<string | null>(null);
	let loading = $state(false);
	let more = $state(false);
	let listError = $state('');
	// the page cursor of the call that failed, so a retry repeats it instead of moving on
	let failedAfter: string | null = null;
	let gate = $state<'signin' | 'settings' | null>(null);

	let pick = $state<SkywardMessage | null>(null);
	let opening = $state<string | null>(null);
	let detail = $state<MessageDetail | null>(null);
	let openError = $state<{ id: string; text: string } | null>(null);
	let sheetOpen = $state(false);
	// a late reply must not swap the message under the reader
	let want: string | null = null;
	let dir = 1;
	let rapid = false;
	let switched = 0;

	let scroller = $state<HTMLDivElement | null>(null);
	let listEl = $state<HTMLUListElement | null>(null);
	let sentinel = $state<HTMLElement | null>(null);
	let hl = $state<{ y: number; h: number } | null>(null);

	let mailW = $state(0);
	let listW = $state<number | null>(savedW());
	let dragging = $state(false);
	let grabbed: { x: number; w: number } | null = null;
	const maxList = $derived(Math.max(MIN_LIST, mailW - MIN_READER - GUTTER));
	const fitW = (w: number): number => Math.min(maxList, Math.max(MIN_LIST, Math.round(w)));
	// derived, so a wider window gets the saved width back
	const shownW = $derived(fitW(listW ?? (mailW - GUTTER) * LIST_SHARE));
	const paneW = $derived(mailW - shownW - GUTTER);

	const cues = scrollCues(() => scroller);

	// a cold open (push tap, bookmark) has no app page behind it to go back to
	let cameFrom = false;
	afterNavigate(({ from }) => {
		if (from) cameFrom = true;
	});
	function back() {
		if (cameFrom) history.back();
		else void gotoApp(location.hostname, '/app');
	}
	const rows = $derived(live ?? app.snapshot?.messages ?? null);
	const unread = $derived(rows?.filter((m) => !m.read).length ?? 0);
	const selected = $derived(pick?.id ?? null);
	const marked = $derived(!phone.current || sheetOpen ? selected : null);

	function failure(e: unknown): string {
		if (e instanceof InboxSignedOut) {
			gate = 'signin';
			return '';
		}
		if (e instanceof ApiError && e.code === 'skyward-required') {
			gate = 'settings';
			return '';
		}
		return errText(e, 'Something went wrong. Please try again.');
	}

	async function load(after: string | null = null) {
		if (after) more = true;
		else loading = true;
		listError = '';
		try {
			const r = await loadRows(after);
			live = r.rows.map((m) => ({ ...m }));
			next = r.next;
		} catch (e) {
			failedAfter = after;
			listError = failure(e);
		} finally {
			loading = more = false;
		}
	}

	onMount(() => {
		void (async () => {
			if (!peek) await app.load();
			const c = cachedList();
			if (c) {
				live = c.rows.map((m) => ({ ...m }));
				next = c.next;
			}
			if (!peek && (!c || !isFresh(c))) await load();
		})();
	});

	async function open(m: SkywardMessage) {
		const same = selected === m.id;
		sheetOpen = true;
		if (same && (detail?.id === m.id || opening === m.id)) return;
		openError = null;
		if (!same) {
			const t = performance.now();
			rapid = t - switched < RAPID_MS;
			switched = t;
			const ids = rows?.map((r) => r.id) ?? [];
			dir = ids.indexOf(m.id) < ids.indexOf(selected ?? '') ? -1 : 1;
			pick = m;
		}
		detail = cachedMessage(m.id);
		want = m.id;
		if (detail) {
			opening = null;
			return;
		}
		opening = m.id;
		try {
			const got = await openMessage(m.id, () => want !== m.id);
			m.read = true;
			const r = rows?.find((x) => x.id === m.id);
			if (r) r.read = true;
			if (want === m.id) detail = got;
		} catch (e) {
			if (want !== m.id) return;
			const text = failure(e);
			if (text) openError = { id: m.id, text };
		} finally {
			if (want === m.id) opening = null;
		}
	}

	function closeSheet() {
		sheetOpen = false;
		const id = selected;
		void tick().then(() => listEl?.querySelector<HTMLElement>(`[data-id="${id}"]`)?.focus());
	}

	function closePane() {
		want = opening = detail = openError = null;
		closeSheet();
		pick = null;
	}

	function grab(e: PointerEvent) {
		if (e.button !== 0) return;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		grabbed = { x: e.clientX, w: shownW };
		dragging = true;
	}

	function pull(e: PointerEvent) {
		if (grabbed) listW = fitW(grabbed.w + e.clientX - grabbed.x);
	}

	function letGo() {
		if (!grabbed) return;
		grabbed = null;
		dragging = false;
		saveW();
	}

	function resetW() {
		listW = null;
		try {
			localStorage.removeItem(W_KEY);
		} catch {}
	}

	function onDividerKey(e: KeyboardEvent) {
		if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home') return;
		e.preventDefault();
		if (e.key === 'Home') return resetW();
		listW = fitW(shownW + (e.key === 'ArrowRight' ? STEP : -STEP));
		saveW();
	}

	function onListKey(e: KeyboardEvent) {
		if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
		const all = [...(listEl?.querySelectorAll<HTMLElement>('.row') ?? [])];
		const at = all.indexOf(document.activeElement as HTMLElement);
		const to = all[at + (e.key === 'ArrowDown' ? 1 : -1)];
		if (!to) return;
		e.preventDefault();
		to.focus();
	}

	const paneIn = (_node: Element): TransitionConfig => ({
		duration: ms(280),
		easing: PUSH,
		css: (t, u) => `opacity: ${t}; transform: translateY(${u * dir * 12}px)`
	});
	const paneOut = (_node: Element): TransitionConfig => ({
		duration: rapid ? 0 : ms(150),
		css: (t, u) => `opacity: ${t}; transform: translateY(${u * dir * -8}px); pointer-events: none`
	});

	const grow = (_node: Element): TransitionConfig => ({
		duration: ms(340),
		easing: PUSH,
		css: (t) => `width: ${t * (paneW + GUTTER)}px`
	});
	const rise = (_node: Element): TransitionConfig => ({
		duration: ms(340),
		easing: PUSH,
		css: (t, u) => `opacity: ${t}; transform: translateY(${u * 14}px)`
	});

	$effect(() => {
		if (!peek && !phone.current && pick) return layer(closePane);
	});

	$effect(() => {
		const ul = listEl;
		const id = marked;
		void rows;
		if (!ul) return;
		const place = () => {
			const el = id ? ul.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`) : null;
			hl = el ? { y: el.offsetTop, h: el.offsetHeight } : null;
		};
		place();
		const ro = new ResizeObserver(place);
		ro.observe(ul);
		return () => ro.disconnect();
	});

	$effect(() => {
		const el = sentinel;
		if (!el || !next) return;
		const io = new IntersectionObserver(
			(hits) => {
				if (hits.some((h) => h.isIntersecting) && next && !more && !listError) void load(next);
			},
			{ root: scroller, rootMargin: '200px' }
		);
		io.observe(el);
		return () => io.disconnect();
	});

	$effect(() => {
		if (peek) return;
		const root = document.documentElement;
		const prev = root.style.overflow;
		let locked = false;
		let lastY: number | null = null;
		const fits = () => window.innerHeight >= (window.innerWidth <= 760 ? 536 : 498);
		const sync = () => {
			locked = fits();
			root.style.overflow = locked ? 'hidden' : prev;
		};
		const own = (t: EventTarget | null): boolean => {
			let n = t instanceof Element ? t : null;
			if (!n || !scroller) return true;
			if (n.closest('[role=dialog], .popup-surface, input, textarea, select')) return true;
			for (; n && n !== document.body; n = n.parentElement) {
				const oy = getComputedStyle(n).overflowY;
				if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight + 1) return true;
			}
			return false;
		};
		const onWheel = (e: WheelEvent) => {
			if (!locked || !scroller || e.ctrlKey || e.defaultPrevented || own(e.target)) return;
			if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
			scroller.scrollTop += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
			e.preventDefault();
		};
		const onStart = (e: TouchEvent) => {
			const t = e.touches[0];
			lastY = null;
			if (locked && t && e.touches.length === 1 && !own(e.target)) lastY = t.clientY;
		};
		const onMove = (e: TouchEvent) => {
			const t = e.touches[0];
			if (lastY === null || !t || !scroller) return;
			scroller.scrollTop += lastY - t.clientY;
			lastY = t.clientY;
			if (e.cancelable) e.preventDefault();
		};
		const onEnd = () => {
			lastY = null;
		};
		sync();
		window.addEventListener('resize', sync);
		window.addEventListener('wheel', onWheel, { passive: false });
		window.addEventListener('touchstart', onStart, { passive: true });
		window.addEventListener('touchmove', onMove, { passive: false });
		window.addEventListener('touchend', onEnd);
		window.addEventListener('touchcancel', onEnd);
		return () => {
			window.removeEventListener('resize', sync);
			window.removeEventListener('wheel', onWheel);
			window.removeEventListener('touchstart', onStart);
			window.removeEventListener('touchmove', onMove);
			window.removeEventListener('touchend', onEnd);
			window.removeEventListener('touchcancel', onEnd);
			root.style.overflow = prev;
		};
	});

	// district wall clock with no zone, parses as local
	function fmtWhen(at: string | null): string {
		if (!at) return '–';
		const d = new Date(at);
		if (at.slice(0, 10) === isoToday()) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
		const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
		if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
		return d.toLocaleDateString(undefined, opts);
	}
</script>

<svelte:head><title>Inbox · Skylight</title></svelte:head>

{#snippet clip(size: number)}
	<svg class="clip" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
		<path d="m20 11-8.5 8.5a5 5 0 0 1-7-7L13 4a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4L14.5 7" />
	</svg>
{/snippet}

<div class="inbox">
	<div class="pghead">
		{#if phone.current}<button class="back" type="button" onclick={back} aria-label="Back"><Icon name="back" size={22} /></button>{/if}
		<h1>Inbox</h1>
		{#if unread > 0}<span class="muted count">{unread} unread</span>{/if}
		{#if loading && rows}<span class="spinner" role="status" aria-label="Checking for new messages"></span>{/if}
	</div>

	{#if gate}
		<div class="card state">
			<Icon name="lock" size={20} />
			{#if gate === 'signin'}
				<p>Sign in to Skylight to read your messages.</p>
				<a class="btn" href="/app/login">Sign in</a>
			{:else}
				<p>Skylight needs your Skyward login to read messages.</p>
				<a class="btn" href="/app/settings">Open Settings</a>
			{/if}
		</div>
	{:else if !rows}
		{#if listError}
			<div class="card state" role="alert">
				<Icon name="message" size={20} />
				<p>{listError}</p>
				<button type="button" class="btn" onclick={() => load()}>Try again</button>
			</div>
		{:else}
			<div class="card rows" aria-busy="true" aria-label="Loading messages">
				{#each [0, 1, 2, 3, 4] as i (i)}
					<div class="skrow"><i class="skeleton l1"></i><i class="skeleton l2"></i><i class="skeleton l3"></i></div>
				{/each}
			</div>
		{/if}
	{:else if rows.length === 0 && !listError}
		<div class="card state">
			<Icon name="message" size={20} />
			<p>{loading ? 'Checking Skyward for messages.' : 'No messages in Skyward.'}</p>
		</div>
	{:else}
		{#if listError}
			<div class="banner" role="alert" transition:fade={{ duration: ms(160) }}>
				<span>{listError}</span>
				<button type="button" class="link" onclick={() => load(failedAfter)}>Try again</button>
			</div>
		{/if}
		<div class="mail" class:dragging bind:clientWidth={mailW}>
			<div class="card rows">
				<i class="fade top pgfade" class:on={cues.past} aria-hidden="true"></i>
				<div class="list edges" class:fdt={cues.past} class:fdb={cues.more} bind:this={scroller}>
					{#if hl}
						<i class="hl" style:height="{hl.h}px" style:transform="translateY({hl.y}px)" aria-hidden="true" transition:fade={{ duration: ms(160) }}></i>
					{/if}
					<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
					<ul bind:this={listEl} onkeydown={onListKey}>
						{#each rows as m (m.id)}
							<li class:unread={!m.read} class:on={marked === m.id}>
								<button
									type="button"
									class="row"
									data-id={m.id}
									aria-busy={opening === m.id}
									aria-current={selected === m.id ? 'true' : undefined}
									aria-label="{m.read ? '' : 'Unread. '}{m.highPriority ? 'High priority. ' : ''}{m.subject || 'No subject'}, from {m.from}{m.hasAttachments ? ', has attachments' : ''}"
									onclick={() => open(m)}
								>
									<i class="dot" aria-hidden="true"></i>
									<span class="line1">
										<span class="from">{m.from}</span>
										{#if m.highPriority}<b class="pri" aria-hidden="true">!</b>{/if}
										{#if m.hasAttachments}{@render clip(13)}{/if}
										{#if opening === m.id}<span class="spinner" aria-hidden="true" in:fade={{ duration: ms(120) }}></span>{/if}
										<span class="when">{fmtWhen(m.at)}</span>
									</span>
									<span class="subj">{m.subject || 'No subject'}</span>
									<span class="prev">{m.preview}</span>
								</button>
							</li>
						{/each}
					</ul>
					{#if next}
						<div class="tail" bind:this={sentinel}>
							{#if more}
								<span class="spinner" role="status" aria-label="Loading more messages"></span>
							{:else}
								<button type="button" class="link" onclick={() => next && load(next)}>Load more</button>
							{/if}
						</div>
					{/if}
				</div>
				<i class="fade bottom pgfade" class:on={cues.more} aria-hidden="true"></i>
			</div>

			{#if !phone.current && pick}
				<div class="slot" style:width="{paneW + GUTTER}px" transition:grow>
					<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
					<div
						class="divider"
						role="separator"
						tabindex="0"
						aria-label="Resize message list"
						aria-orientation="vertical"
						aria-valuenow={shownW}
						aria-valuemin={MIN_LIST}
						aria-valuemax={maxList}
						onpointerdown={grab}
						onpointermove={pull}
						onpointerup={letGo}
						onpointercancel={letGo}
						onlostpointercapture={letGo}
						ondblclick={resetW}
						onkeydown={onDividerKey}
					></div>
					<!-- fixed width inside the clip, so text can't rewrap as it opens -->
					<div class="card pane" style:width="{paneW}px" transition:rise>
						{#each [pick] as p (p.id)}
							<div class="page" in:paneIn out:paneOut>
								<InboxReader head={p} detail={detail?.id === p.id ? detail : cachedMessage(p.id)} error={openError?.id === p.id ? openError.text : ''} onretry={() => open(p)} onclose={closePane} fail={failure} focus />
							</div>
						{/each}
					</div>
				</div>
			{/if}
		</div>
	{/if}
</div>

{#if phone.current && sheetOpen && pick && !gate}
	<Sheet onclose={closeSheet} label={pick.subject || 'Message'} fill phonePad="4px 18px calc(20px + env(safe-area-inset-bottom, 0px))">
		<InboxReader head={pick} detail={detail?.id === pick.id ? detail : null} error={openError?.id === pick.id ? openError.text : ''} scroll={false} onretry={() => pick && open(pick)} fail={failure} />
	</Sheet>
{/if}

<style>
	/* clip, hidden would make this the sticky header's scroller */
	.inbox { display: flex; flex-direction: column; height: max(calc(100dvh - 78px), 420px); min-height: 0; overflow: clip; }
	.pghead { position: sticky; top: 22px; z-index: 5; flex: none; display: flex; align-items: center; gap: 12px; padding-bottom: 16px; min-height: 2.2rem; background: var(--bg); box-shadow: 0 -22px 0 var(--bg); }
	h1 { margin: 0; font-size: var(--fs-xl); font-weight: 700; letter-spacing: -0.02em; }
	.back { display: grid; place-items: center; width: 44px; height: 44px; margin: -4px -10px -4px -12px; padding: 0; border: 0; border-radius: 999px; background: none; color: var(--text); cursor: pointer; transition: background-color 0.2s ease; }
	.back:active { background: var(--surface-2); }
	.back:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
	.count { font-size: var(--fs-sm); }

	.state { flex: none; display: flex; align-items: center; gap: 12px; flex-wrap: wrap; color: var(--text-2); }
	.state p { margin: 0; flex: 1 1 220px; }
	.banner { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 12px; margin-bottom: 10px; border: 1px solid var(--border); border-radius: var(--radius); font-size: var(--fs-sm); color: var(--text-2); }
	.link { padding: 0; border: 0; background: none; color: var(--text); font: inherit; font-size: var(--fs-sm); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; white-space: nowrap; }
	.link:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

	.mail { flex: 1 1 auto; min-height: 0; display: flex; }
	.mail.dragging { user-select: none; -webkit-user-select: none; }
	.mail .rows { flex: 1 1 0; }
	.slot { flex: none; display: flex; min-height: 0; overflow: hidden; }
	.divider { position: relative; flex: none; width: 10px; margin: 0 2px; border-radius: 999px; cursor: col-resize; touch-action: none; }
	.divider::after { content: ''; position: absolute; top: 0; bottom: 0; left: 4px; width: 2px; border-radius: 999px; background: var(--border); opacity: 0; transition: opacity 0.2s ease, background-color 0.2s ease; }
	@media (hover: hover) {
		.divider:hover::after { opacity: 1; }
	}
	.dragging .divider::after { opacity: 1; background: var(--text-3); }
	.divider:focus-visible { outline: none; }
	.divider:focus-visible::after { opacity: 1; background: var(--accent); }
	.rows { position: relative; display: flex; flex-direction: column; min-width: 0; min-height: 0; padding: 0; overflow: hidden; }
	.list { position: relative; flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; padding: 6px; overscroll-behavior: contain; --fd-bh: 36px; }
	.list ul { list-style: none; margin: 0; padding: 0; }
	.pane { position: relative; flex: none; min-height: 0; padding: 0; overflow: hidden; }
	.page { position: absolute; inset: 0; }

	.fade { position: absolute; left: 0; right: 0; z-index: 2; pointer-events: none; opacity: 0; transition: opacity 0.2s ease; }
	.fade.on { opacity: 1; }
	.fade.top { top: 0; height: 28px; background: linear-gradient(to bottom, var(--surface), transparent); }
	.fade.bottom { bottom: 0; height: 36px; background: linear-gradient(to bottom, transparent, var(--surface)); }

	.hl { position: absolute; top: 0; left: 6px; right: 6px; border-radius: var(--radius-md); background: var(--surface-2); transition: transform 0.34s cubic-bezier(0.32, 0.72, 0, 1); }
	.row {
		position: relative;
		z-index: 1;
		display: grid;
		grid-template-columns: 7px minmax(0, 1fr);
		column-gap: 9px;
		row-gap: 1px;
		width: 100%;
		padding: 10px 12px 11px 10px;
		background: none;
		border: 0;
		border-radius: var(--radius-md);
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
		scroll-margin-block: 28px;
		transition:
			background-color 0.2s ease,
			transform 0.25s cubic-bezier(0.3, 1.4, 0.5, 1);
	}
	@media (hover: hover) {
		li:not(.on) .row:hover { background: color-mix(in srgb, var(--surface-2) 55%, transparent); }
	}
	.row:active { transform: scale(0.985); }
	.row:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
	.dot { grid-row: 1; width: 7px; height: 7px; align-self: center; border-radius: 999px; background: var(--accent); opacity: 0; transform: scale(0.4); transition: opacity 0.2s ease, transform 0.25s cubic-bezier(0.3, 1.4, 0.5, 1); }
	.unread .dot { opacity: 1; transform: none; }
	.line1, .subj, .prev { grid-column: 2; }
	.line1 { display: flex; align-items: center; gap: 6px; min-width: 0; min-height: 1.2rem; font-size: var(--fs-sm); color: var(--text-2); }
	.line1 .from { flex: 1 1 auto; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: var(--fs-sm); }
	.unread .from { color: var(--text); font-weight: 600; }
	.pri { flex: none; color: var(--warn); font-weight: 700; }
	.when { flex: none; color: var(--text-3); white-space: nowrap; }
	.line1 .spinner { flex: none; width: 12px; height: 12px; color: var(--text-3); }
	.clip { flex: none; color: var(--text-3); }
	.subj { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: var(--fs-base); font-weight: 500; color: var(--text-2); transition: color 0.2s ease; }
	.unread .subj, .on .subj { color: var(--text); }
	.unread .subj { font-weight: 650; }
	.prev { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: var(--fs-sm); color: var(--text-3); }
	.tail { display: flex; justify-content: center; padding: 12px; }

	.skrow { display: flex; flex-direction: column; gap: 7px; padding: 13px 12px 13px 26px; }
	.skrow i { display: block; height: 11px; border-radius: var(--radius-sm); }
	.l1 { width: 34%; }
	.l2 { width: 62%; }
	.l3 { width: 88%; }

	@media (max-width: 1024px) {
		.inbox { height: max(calc(100dvh - 60px), 420px); }
	}
	@media (max-width: 760px) {
		.inbox { height: max(calc(100dvh - 116px), 420px); margin-bottom: -40px; }
		.pghead { top: 18px; box-shadow: 0 -18px 0 var(--bg); }
		.mail { display: flex; flex-direction: column; margin-inline: 6px; }
		.mail .rows { flex: 1 1 auto; }
	}
</style>
