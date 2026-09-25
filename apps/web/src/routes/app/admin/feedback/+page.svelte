<script lang="ts">
	import { onMount } from 'svelte';
	import { FEEDBACK_MAX_LENGTH, type FeedbackView } from '@skylight/core';
	import { feedbackCache } from '$lib/adminCache';
	import { scrollCues } from '$lib/scrollCues.svelte';
	import { apiCall, ApiError } from '$lib/state.svelte';
	import { showToast } from '$lib/toast.svelte';

	const cues = scrollCues();

	type Status = FeedbackView['status'];

	// access is gated server-side via ADMIN_USERNAMES, not in this component
	let items = $state<FeedbackView[]>([]);
	let loading = $state(true);
	let denied = $state(false);
	let err = $state('');
	let busy = $state('');
	let confirmId = $state<string | null>(null);
	let replyId = $state<string | null>(null);
	let replyText = $state('');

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
			err = '';
		} catch (e) {
			if (e instanceof ApiError && (e.status === 404 || e.status === 401)) denied = true;
			else if (!cached) err = e instanceof Error ? e.message : 'Could not load feedback.';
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
		err = '';
		try {
			await apiCall('POST', `/app/api/admin/feedback/${f.id}/status`, { status });
			items = items.map((x) => (x.id === f.id ? { ...x, status } : x));
			feedbackCache.items = items;
		} catch (e) {
			err = e instanceof Error ? e.message : 'Could not update that entry.';
		} finally {
			busy = '';
		}
	}

	function startReply(f: FeedbackView) {
		confirmId = null;
		replyId = f.id;
		replyText = f.reply?.text ?? '';
	}

	async function sendReply(f: FeedbackView) {
		if (busy || !replyText.trim()) return;
		busy = f.id;
		err = '';
		try {
			await apiCall('POST', `/app/api/admin/feedback/${f.id}/reply`, { reply: replyText });
			const text = replyText.trim();
			items = items.map((x) => (x.id === f.id ? { ...x, reply: { text, at: Date.now(), seen: false, seenAt: null } } : x));
			feedbackCache.items = items;
			replyId = null;
			showToast('Reply sent.');
		} catch (e) {
			err = e instanceof Error ? e.message : 'Could not send that reply.';
		} finally {
			busy = '';
		}
	}

	async function remove(f: FeedbackView) {
		if (busy) return;
		busy = f.id;
		err = '';
		try {
			await apiCall('POST', `/app/api/admin/feedback/${f.id}/delete`);
			items = items.filter((x) => x.id !== f.id);
			feedbackCache.items = items;
			confirmId = null;
			showToast('Feedback deleted.');
		} catch (e) {
			err = e instanceof Error ? e.message : 'Could not delete that entry.';
		} finally {
			busy = '';
		}
	}

	const CATEGORY: Record<FeedbackView['category'], string> = { bug: 'Bug', idea: 'Idea', other: 'Other' };
	const STATUS: Record<Status, string> = { new: 'New', read: 'Read', resolved: 'Resolved' };
	const when = (ms: number) => new Date(ms).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' });
	const sender = (f: FeedbackView) => (f.anonymous ? 'guest or deleted account' : (f.username ?? 'account not found'));
</script>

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
			<p class="muted sub">Newest first. Entries from guests or deleted accounts have no account attached, so they can't be replied to.</p>
			<i class="fade top" class:on={cues.past} aria-hidden="true"></i>
		</header>

		{#if err}<p class="banner err" role="alert">{err}</p>{/if}

		{#if loading}
			<p class="muted">Loading…</p>
		{:else if items.length === 0}
			<p class="muted">No feedback yet.</p>
		{:else}
			<ul class="list">
				{#each items as f (f.id)}
					<li class="card item">
						<div class="top">
							<span class="pill">{CATEGORY[f.category]}</span>
							<span class="pill st-{f.status}">{STATUS[f.status]}</span>
							<time class="faint small" datetime={new Date(f.createdAt).toISOString()}>{when(f.createdAt)}</time>
						</div>
						<p class="from small"><span class="faint">From</span> {sender(f)}</p>
						<p class="msg">{f.message}</p>

						{#if f.reply}
							<div class="reply">
								<p class="small faint">
									Your reply, {when(f.reply.at)}, {f.reply.seenAt != null ? `read ${when(f.reply.seenAt)}` : 'not read yet'}
								</p>
								<p class="msg">{f.reply.text}</p>
							</div>
						{/if}

						{#if replyId === f.id}
							<form
								class="rform"
								onsubmit={(e) => {
									e.preventDefault();
									void sendReply(f);
								}}
							>
								<textarea
									bind:value={replyText}
									rows="3"
									maxlength={FEEDBACK_MAX_LENGTH}
									required
									disabled={busy === f.id}
									aria-label="Reply to {sender(f)}"
								></textarea>
								<div class="acts">
									<button class="btn primary" type="submit" disabled={busy === f.id || !replyText.trim()}>
										{busy === f.id ? 'Sending…' : 'Send reply'}
									</button>
									<button class="btn" type="button" disabled={busy === f.id} onclick={() => (replyId = null)}>Cancel</button>
								</div>
							</form>
						{/if}

						<div class="acts">
							{#if confirmId === f.id}
								<span class="small">Delete this entry for good?</span>
								<button class="btn del" disabled={busy === f.id} onclick={() => remove(f)}>
									{busy === f.id ? 'Deleting…' : 'Yes, delete'}
								</button>
								<button class="btn" disabled={busy === f.id} onclick={() => (confirmId = null)}>Cancel</button>
							{:else}
								{#if !f.anonymous && replyId !== f.id}
									<button class="btn" disabled={!!busy} onclick={() => startReply(f)}>{f.reply ? 'Edit reply' : 'Reply'}</button>
								{/if}
								{#if f.status === 'new'}
									<button class="btn" disabled={!!busy} onclick={() => setStatus(f, 'read')}>Mark read</button>
								{/if}
								{#if f.status === 'resolved'}
									<button class="btn" disabled={!!busy} onclick={() => setStatus(f, 'read')}>Reopen</button>
								{:else}
									<button class="btn" disabled={!!busy} onclick={() => setStatus(f, 'resolved')}>Resolve</button>
								{/if}
								<button class="btn del" disabled={!!busy} onclick={() => (confirmId = f.id)}>Delete</button>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		{/if}
		<i class="fade bottom" class:on={cues.more} aria-hidden="true"></i>
	</div>
{/if}

<style>
	.page {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	/* frozen under the tabs while the page scrolls, the margin/padding pair keeps the resting height */
	.head {
		position: sticky;
		top: calc(14px + var(--tabs-h, 0px));
		z-index: 5;
		background: var(--bg);
		padding: 16px 0 8px;
		margin: -16px 0 -8px;
	}
	.head h1 {
		margin: 0;
	}
	.fade {
		pointer-events: none;
		opacity: 0;
		transition: opacity 0.2s ease;
	}
	.fade.on {
		opacity: 1;
	}
	.fade.top {
		position: absolute;
		left: 0;
		right: 0;
		top: 100%;
		height: 28px;
		background: linear-gradient(to bottom, var(--bg), transparent);
	}
	/* fixed, not sticky, the whole page scrolls under it, sits above the phone's 84px bottom nav */
	.fade.bottom {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		height: 36px;
		z-index: 15;
		background: linear-gradient(to bottom, transparent, var(--bg));
	}
	@media (max-width: 760px) {
		.fade.bottom {
			bottom: 84px;
		}
	}
	.sub {
		margin: 4px 0 0;
	}
	.small {
		font-size: var(--fs-sm);
	}
	.banner.err {
		color: var(--bad);
		margin: 0;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.item {
		display: flex;
		flex-direction: column;
		gap: 10px;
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
</style>
