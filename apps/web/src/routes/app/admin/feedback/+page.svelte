<script lang="ts">
	import { onMount } from 'svelte';
	import { flip } from 'svelte/animate';
	import { backOut, cubicOut } from 'svelte/easing';
	import { MediaQuery } from 'svelte/reactivity';
	import { crossfade, fade, fly, scale, slide } from 'svelte/transition';
	import { FEEDBACK_MAX_LENGTH, type FeedbackView } from '@skylight/core';
	import { feedbackCache } from '$lib/adminCache';
	import Icon from '$lib/components/Icon.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { ms } from '$lib/motion';
	import { scrollCues } from '$lib/scrollCues.svelte';
	import { layer } from '$lib/layers';
	import { apiCall, ApiError, errText } from '$lib/state.svelte';
	import { showToast } from '$lib/toast.svelte';

	let scroller = $state<HTMLDivElement | null>(null);
	const cues = scrollCues(() => scroller);

	type Status = FeedbackView['status'];

	// access is gated server-side via ADMIN_USERNAMES, not in this component
	let items = $state<FeedbackView[]>([]);
	let loading = $state(true);
	let denied = $state(false);
	let busy = $state('');
	let confirmId = $state<string | null>(null);

	const DRAFTS_KEY = 'skylight:reply-drafts';
	function loadDrafts(): Record<string, string> {
		try {
			const v: unknown = JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? '{}');
			return v && typeof v === 'object' ? (v as Record<string, string>) : {};
		} catch {
			return {};
		}
	}
	let drafts = $state<Record<string, string>>(loadDrafts());
	function saveDraft(id: string, text: string) {
		const next = { ...drafts };
		if (text.trim()) next[id] = text;
		else delete next[id];
		drafts = next;
		try {
			localStorage.setItem(DRAFTS_KEY, JSON.stringify(next));
		} catch {
			/* blocked or full; the draft still lives for this page load */
		}
	}
	let replyId = $state<string | null>(null);
	let replyText = $state('');
	let shown = $state<string | null>(null);
	let lbPanel = $state<HTMLDivElement | null>(null);
	const phone = new MediaQuery('(max-width: 760px)', false);
	let showResolved = $state(false);

	const newest = (a: FeedbackView, b: FeedbackView) => b.createdAt - a.createdAt;
	const unreplied = (a: FeedbackView, b: FeedbackView) => Number(!!a.reply) - Number(!!b.reply) || newest(a, b);
	const open = $derived(items.filter((f) => f.status !== 'resolved').sort(unreplied));
	const done = $derived(items.filter((f) => f.status === 'resolved').sort(newest));

	// resolve/reopen flies the card to the other list; with no counterpart (deleted, or resolved while
	// the resolved list is collapsed) it just slides away
	const [send, receive] = crossfade({
		duration: (d) => ms(Math.min(520, Math.max(320, Math.sqrt(d) * 18))),
		easing: cubicOut,
		fallback: (node) => slide(node, { duration: ms(320), easing: cubicOut })
	});

	// show cached items right away on switching back from usage, refetch quietly underneath
	async function load() {
		const cached = feedbackCache.items;
		if (cached) {
			items = cached;
			loading = false;
		}
		try {
			items = (await apiCall<{ items: FeedbackView[] }>('GET', '/app/api/admin/feedback')).items;
			feedbackCache.items = items;
		} catch (e) {
			if (e instanceof ApiError && (e.status === 404 || e.status === 401)) denied = true;
			else if (!cached) showToast(errText(e, 'Could not load feedback.'), 'error');
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		load();
	});

	async function setStatus(f: FeedbackView, status: Status) {
		if (busy) return;
		busy = f.id;
		try {
			await apiCall('POST', `/app/api/admin/feedback/${f.id}/status`, { status });
			items = items.map((x) => (x.id === f.id ? { ...x, status } : x));
			feedbackCache.items = items;
		} catch (e) {
			showToast(errText(e, 'Could not update that entry.'), 'error');
		} finally {
			busy = '';
		}
	}

	function startReply(f: FeedbackView) {
		confirmId = null;
		replyId = f.id;
		replyText = drafts[f.id] ?? f.reply?.text ?? '';
	}

	async function sendReply(f: FeedbackView) {
		if (busy || !replyText.trim()) return;
		busy = f.id;
		try {
			await apiCall('POST', `/app/api/admin/feedback/${f.id}/reply`, { reply: replyText });
			const text = replyText.trim();
			items = items.map((x) => (x.id === f.id ? { ...x, reply: { text, at: Date.now(), seen: false, seenAt: null } } : x));
			feedbackCache.items = items;
			replyId = null;
			saveDraft(f.id, '');
			showToast(f.reply ? 'Reply updated.' : 'Reply sent.');
		} catch (e) {
			showToast(errText(e, 'Could not send that reply.'), 'error');
		} finally {
			busy = '';
		}
	}

	async function remove(f: FeedbackView) {
		if (busy) return;
		busy = f.id;
		try {
			await apiCall('POST', `/app/api/admin/feedback/${f.id}/delete`);
			items = items.filter((x) => x.id !== f.id);
			feedbackCache.items = items;
			confirmId = null;
			showToast('Feedback deleted.');
		} catch (e) {
			showToast(errText(e, 'Could not delete that entry.'), 'error');
		} finally {
			busy = '';
		}
	}

	const CATEGORY: Record<FeedbackView['category'], string> = { bug: 'Bug', idea: 'Idea', other: 'Other' };
	const STATUS: Record<Status, string> = { new: 'New', read: 'Read', resolved: 'Resolved' };
	const when = (ms: number) => new Date(ms).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' });
	const imgSrc = (id: string, pos: number): string => `/app/api/admin/feedback/${id}/image/${pos}`;
	// rows without an account are old guest entries or deleted accounts
	const sender = (f: FeedbackView) => (f.from === 'account' ? f.username : 'Former guest');

	$effect(() => {
		if (shown && !phone.current) return layer(() => (shown = null));
	});

	$effect(() => {
		if (!lbPanel) return;
		const from = document.activeElement as HTMLElement | null;
		lbPanel.focus();
		return () => from?.focus();
	});
</script>


{#snippet entry(f: FeedbackView)}
	<div class="top">
		<span class="pill">{CATEGORY[f.category]}</span>
		<!-- keyed so a status change pops the new pill in instead of swapping text -->
		{#key f.status}<span class="pill st-{f.status}" in:scale={{ start: 0.6, duration: ms(420), easing: backOut }}>{STATUS[f.status]}</span>{/key}
		<time class="faint small" datetime={new Date(f.createdAt).toISOString()}>{when(f.createdAt)}</time>
	</div>
	<p class="from small"><span class="faint">From</span> {sender(f)}</p>
	<p class="msg">{f.message}</p>
	{#if f.images.length}
		<div class="thumbs">
			{#each f.images as im (im.pos)}
				<button class="thumb" type="button" aria-label="Open image {im.pos + 1}" onclick={() => (shown = imgSrc(f.id, im.pos))}>
					<img src={imgSrc(f.id, im.pos)} alt="Attachment {im.pos + 1}" loading="lazy" />
				</button>
			{/each}
		</div>
	{/if}

	{#if f.reply && replyId !== f.id}
		<div class="reply" in:slide={{ duration: ms(320), easing: cubicOut }}>
			<p class="small faint">
				Your reply, {when(f.reply.at)}, {f.reply.seenAt != null ? `read ${when(f.reply.seenAt)}` : 'not read yet'}
			</p>
			<p class="msg">{f.reply.text}</p>
		</div>
	{/if}

	{#if replyId === f.id}
		<form
			class="rform"
			transition:slide={{ duration: ms(280), easing: cubicOut }}
			onsubmit={(e) => {
				e.preventDefault();
				void sendReply(f);
			}}
		>
			<textarea
				bind:value={replyText}
				oninput={() => saveDraft(f.id, replyText)}
				rows="3"
				maxlength={FEEDBACK_MAX_LENGTH}
				required
				disabled={busy === f.id}
				aria-label="Reply to {sender(f)}"
			></textarea>
			<div class="acts">
				<button class="btn primary" class:working={busy === f.id} type="submit" disabled={busy === f.id || !replyText.trim()}>
					{busy === f.id ? 'Sending…' : f.reply ? 'Save edit' : 'Send reply'}
				</button>
				<button class="btn" type="button" disabled={busy === f.id} onclick={() => (replyId = null)}>Cancel</button>
			</div>
		</form>
	{/if}

	{#key confirmId === f.id}
	<div class="acts" in:fly={{ y: 8, duration: ms(240), easing: cubicOut }}>
		{#if confirmId === f.id}
			<span class="small">Delete this entry?</span>
			<button class="btn del" class:working={busy === f.id} disabled={busy === f.id} onclick={() => remove(f)}>
				{busy === f.id ? 'Deleting…' : 'Yes, delete'}
			</button>
			<button class="btn" disabled={busy === f.id} onclick={() => (confirmId = null)}>Cancel</button>
		{:else}
			{#if f.from === 'account' && !f.reply && replyId !== f.id}
				<button class="btn" disabled={!!busy} onclick={() => startReply(f)}>{drafts[f.id] ? 'Continue reply' : 'Reply'}</button>
			{:else if f.reply && f.reply.seenAt == null && replyId !== f.id}
				<button class="btn" disabled={!!busy} onclick={() => startReply(f)}>Edit reply</button>
			{/if}
			{#if f.status === 'new'}
				<button class="btn" class:working={busy === f.id} disabled={!!busy} onclick={() => setStatus(f, 'read')}>Mark read</button>
			{/if}
			{#if f.status === 'resolved'}
				<button class="btn" class:working={busy === f.id} disabled={!!busy} onclick={() => setStatus(f, 'read')}>Reopen</button>
			{:else}
				<button class="btn" class:working={busy === f.id} disabled={!!busy} onclick={() => setStatus(f, 'resolved')}>Resolve</button>
			{/if}
			<button class="btn del" disabled={!!busy} onclick={() => (confirmId = f.id)}>Delete</button>
		{/if}
	</div>
	{/key}
{/snippet}

<svelte:head>
	<title>Feedback · Skylight</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if denied}
	<p class="muted">Not found.</p>
{:else}
	<div class="page">
		<header class="head">
			<h1>Feedback</h1>
		</header>
		<div class="bodywrap">
			<i class="fade top pgfade" class:on={cues.past} aria-hidden="true"></i>
			<div class="scroller edges" class:fdt={cues.past} class:fdb={cues.more} bind:this={scroller}>

		{#if loading}
			<p class="muted">Loading…</p>
		{:else if items.length === 0}
			<p class="muted">No feedback yet.</p>
		{:else}
			<section class="sec" aria-labelledby="fb-open">
				<h2 id="fb-open" class="sh">Unresolved <span class="count num">{open.length}</span></h2>
				{#if open.length === 0}
					<p class="muted" in:fade={{ duration: ms(200) }}>Nothing open.</p>
				{/if}
				<ul class="list">
					{#each open as f (f.id)}
						<li
							class="card item"
							animate:flip={{ duration: ms(420), easing: cubicOut }}
							in:receive={{ key: f.id }}
							out:send={{ key: f.id }}
						>
							{@render entry(f)}
						</li>
					{/each}
				</ul>
			</section>
			<section class="sec" aria-labelledby="fb-done">
				<h2 id="fb-done" class="sh">
					<button class="shbtn" type="button" aria-expanded={showResolved} aria-controls="fb-done-list" onclick={() => (showResolved = !showResolved)}>
						Resolved <span class="count num">{done.length}</span>
						<span class="chev" class:on={showResolved} aria-hidden="true"><Icon name="back" size={14} /></span>
					</button>
				</h2>
				{#if showResolved}
					<div id="fb-done-list" transition:slide={{ duration: ms(320), easing: cubicOut }}>
						{#if done.length === 0}
							<p class="muted">Nothing resolved yet.</p>
						{/if}
						<ul class="list">
							{#each done as f (f.id)}
								<li
									class="card item"
									animate:flip={{ duration: ms(420), easing: cubicOut }}
									in:receive={{ key: f.id }}
									out:send={{ key: f.id }}
								>
									{@render entry(f)}
								</li>
							{/each}
						</ul>
					</div>
				{/if}
			</section>
		{/if}
			</div>
			<i class="fade bottom pgfade" class:on={cues.more} aria-hidden="true"></i>
		</div>
	</div>
{/if}

<!-- one else-if chain, a nested if would skip the sheet's slide-out -->
{#if shown && phone.current}
	<Sheet bind:panel={lbPanel} onclose={() => (shown = null)} label="Image" z={60} phonePad="0 12px calc(12px + env(safe-area-inset-bottom, 0px))">
		<img class="lbimg" src={shown} alt="Attachment" />
	</Sheet>
{:else if shown}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -- escape closes it through layers -->
	<div class="lb" role="dialog" aria-modal="true" aria-label="Image" tabindex="-1" onclick={(e) => e.target !== e.currentTarget || (shown = null)} transition:fade={{ duration: ms(200) }}>
		<img src={shown} alt="Attachment" in:scale={{ start: 0.92, duration: ms(260), easing: cubicOut }} />
		<button class="lbx btn" type="button" aria-label="Close" onclick={() => (shown = null)}>Close</button>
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
	.head h1 {
		margin: 0;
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
	.small {
		font-size: var(--fs-sm);
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.sh {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0 0 12px;
		font-size: var(--fs-lg);
	}
	.count {
		font-size: var(--fs-xs);
		font-weight: 500;
		padding: 2px 8px;
		border-radius: 999px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		color: var(--text-2);
	}
	.shbtn {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		cursor: pointer;
	}
	.shbtn:focus-visible { outline: 2px solid var(--text-3); outline-offset: 4px; border-radius: 6px; }
	/* the back chevron turned to point down while closed, up while open */
	.chev {
		display: grid;
		place-items: center;
		color: var(--text-3);
		rotate: -90deg;
		transition: rotate 0.32s cubic-bezier(0.34, 1.3, 0.5, 1), color 0.2s ease;
	}
	.chev.on { rotate: 90deg; }
	.shbtn:hover .chev { color: var(--text); }
	/* margin, not a list gap, so a removed entry's slide-out takes its spacing with it */
	.item {
		display: flex;
		flex-direction: column;
		gap: 10px;
		margin-bottom: 12px;
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
	}
	.top time {
		margin-left: auto;
	}
	.pill {
		font-size: var(--fs-xs);
		padding: 2px 9px;
		border-radius: 999px;
		border: 1px solid var(--border);
		color: var(--text-2);
	}
	.pill.st-new {
		color: var(--accent);
		border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
	}
	.pill.st-resolved {
		color: var(--good);
		border-color: color-mix(in srgb, var(--good) 45%, var(--border));
	}
	.from {
		margin: 0;
	}
	.msg {
		margin: 0;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		line-height: 1.5;
	}
	.thumbs {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.thumb {
		width: 72px;
		height: 72px;
		padding: 0;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--surface-2);
		overflow: hidden;
		cursor: zoom-in;
		transition: transform 0.18s cubic-bezier(0.34, 1.7, 0.5, 1);
	}
	.thumb:hover { transform: scale(1.05); }
	.thumb:focus-visible { outline: 2px solid var(--text-3); outline-offset: 2px; }
	.thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
	.lb {
		position: fixed;
		inset: 0;
		z-index: 60;
		display: grid;
		place-items: center;
		padding: 24px;
		background: color-mix(in srgb, var(--bg) 82%, transparent);
		backdrop-filter: blur(4px);
		cursor: zoom-out;
	}
	.lb img {
		max-width: 100%;
		max-height: calc(100vh - 96px);
		border-radius: 10px;
		box-shadow: var(--shadow);
		cursor: default;
	}
	.lbx { position: absolute; top: 16px; right: 16px; }
	.lbimg { align-self: center; min-height: 0; max-width: 100%; border-radius: 10px; object-fit: contain; }
	.reply {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 10px 12px;
		border-left: 2px solid var(--border);
		background: var(--surface-2);
		border-radius: 0 8px 8px 0;
	}
	.reply p {
		margin: 0;
	}
	.rform {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.rform textarea {
		width: 100%;
		padding: 10px 12px;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		font: inherit;
		resize: vertical;
	}
	@media (max-width: 760px) {
		.rform textarea { font-size: 1rem; }
	}
	.acts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
	}
	.btn.del {
		color: var(--bad);
	}
	.btn.del:hover:not(:disabled) {
		background: var(--bad);
		color: var(--accent-text);
		border-color: var(--bad);
	}
	/* press, hover and in-flight feedback for every action on an entry */
	.acts .btn {
		transition:
			transform 0.18s cubic-bezier(0.34, 1.7, 0.5, 1),
			background-color 0.2s ease,
			border-color 0.2s ease,
			color 0.2s ease,
			opacity 0.2s ease;
	}
	.acts .btn:hover:not(:disabled) {
		transform: translateY(-1px);
	}
	.acts .btn:active:not(:disabled) {
		transform: scale(0.94);
	}
	.btn.working::before {
		content: '';
		display: inline-block;
		width: 11px;
		height: 11px;
		margin-right: 8px;
		vertical-align: -1px;
		border: 2px solid currentColor;
		border-right-color: transparent;
		border-radius: 50%;
		animation: fbspin 0.7s linear infinite;
	}
	@keyframes fbspin {
		to {
			transform: rotate(360deg);
		}
	}
	:global(:root[data-motion='reduce']) .acts .btn,
	:global(:root[data-motion='reduce']) .chev,
	:global(:root[data-motion='reduce']) .btn.working::before {
		transition: none;
		animation: none;
	}
</style>
