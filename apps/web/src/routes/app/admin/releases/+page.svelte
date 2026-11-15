<script lang="ts">
	// publish a release alert and see who has been shown it, access is gated server-side via ADMIN_USERNAMES
	import { onMount } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { slide } from 'svelte/transition';
	import { RELEASE_BODY_MAX, RELEASE_TITLE_MAX, type ReleaseAdminView } from '@skylight/core';
	import { ms } from '$lib/motion';
	import { scrollCues } from '$lib/scrollCues.svelte';
	import { apiCall, ApiError, errText } from '$lib/state.svelte';
	import { showToast } from '$lib/toast.svelte';

	let scroller = $state<HTMLDivElement | null>(null);
	const cues = scrollCues(() => scroller);
	let data = $state<ReleaseAdminView | null>(null);
	let loading = $state(true);
	let denied = $state(false);
	let busy = $state(false);
	let confirmDel = $state(false);
	let confirmPub = $state(false);
	let title = $state('');
	let body = $state('');

	async function load() {
		try {
			data = await apiCall<ReleaseAdminView>('GET', '/app/api/admin/releases');
		} catch (e) {
			if (e instanceof ApiError && (e.status === 404 || e.status === 401)) denied = true;
			else showToast(errText(e, 'Could not load releases.'), 'error');
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		load();
	});

	async function publish() {
		if (busy || !title.trim() || !body.trim()) return;
		busy = true;
		try {
			await apiCall('POST', '/app/api/admin/releases', { title, body });
			confirmPub = false;
			title = '';
			body = '';
			await load();
			showToast('Release published.');
		} catch (e) {
			showToast(errText(e, 'Could not publish that release.'), 'error');
		} finally {
			busy = false;
		}
	}

	async function removeLatest() {
		if (busy) return;
		busy = true;
		try {
			await apiCall('POST', '/app/api/admin/releases/delete');
			confirmDel = false;
			await load();
			showToast('Release deleted.');
		} catch (e) {
			showToast(errText(e, 'Could not delete that release.'), 'error');
		} finally {
			busy = false;
		}
	}

	const when = (ms: number) => new Date(ms).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' });
</script>

<svelte:head>
	<title>Releases · Skylight</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#if denied}
	<p class="muted">Not found.</p>
{:else}
	<div class="page">
		<header class="head">
			<h1>Releases</h1>
			<p class="muted sub">Every signed-in user sees the latest release once. The version is the previous one plus 1.</p>
		</header>
		<div class="bodywrap">
			<i class="fade top pgfade" class:on={cues.past} aria-hidden="true"></i>
			<div class="scroller edges" class:fdt={cues.past} class:fdb={cues.more} bind:this={scroller}>

			<form
				class="card form"
				onsubmit={(e) => {
					e.preventDefault();
					if (confirmPub) void publish();
					else confirmPub = true;
				}}
			>
				<h2>New release{data ? ` · v${data.latest + 1}` : ''}</h2>
				<input bind:value={title} maxlength={RELEASE_TITLE_MAX} required disabled={busy} placeholder="Title" aria-label="Title" />
				<textarea bind:value={body} rows="5" maxlength={RELEASE_BODY_MAX} required disabled={busy} placeholder="Message" aria-label="Message"></textarea>
				<div class="acts">
					{#if confirmPub}
						<span class="small" role="status">Every signed-in user will see this once. Publish it?</span>
						<button class="btn primary" type="submit" disabled={busy || !title.trim() || !body.trim()}>{busy ? 'Working…' : 'Yes, publish'}</button>
						<button class="btn" type="button" disabled={busy} onclick={() => (confirmPub = false)}>Cancel</button>
					{:else}
						<button class="btn primary" type="submit" disabled={busy || !title.trim() || !body.trim()}>Publish</button>
					{/if}
				</div>
			</form>

			{#if loading}
				<p class="muted">Loading…</p>
			{:else if data}
				<section class="card">
					<h2>Seen</h2>
					<p class="muted small">
						{#if data.latest}{data.seenLatest} of {data.total} users have seen v{data.latest}.{:else}Nothing published yet.{/if}
					</p>
				</section>

				<section class="card">
					<h2>Previous releases</h2>
					{#if data.releases.length === 0}
						<p class="muted small">No releases yet.</p>
					{:else}
						<ul class="rows">
							{#each data.releases as r, i (r.version)}
								<li class="row" transition:slide={{ duration: ms(280), easing: cubicOut }}>
									<span class="tag">v{r.version}</span>
									<span class="rt">{r.title}</span>
									<time class="faint small" datetime={new Date(r.createdAt).toISOString()}>{when(r.createdAt)}</time>
									{#if i === 0}
										<span class="acts">
											{#if confirmDel}
												<span class="small">Delete this release?</span>
												<button class="btn del" type="button" disabled={busy} onclick={removeLatest}>Yes, delete</button>
												<button class="btn" type="button" disabled={busy} onclick={() => (confirmDel = false)}>Cancel</button>
											{:else}
												<button class="btn del" type="button" disabled={busy} onclick={() => (confirmDel = true)}>Delete</button>
											{/if}
										</span>
									{/if}
								</li>
							{/each}
						</ul>
					{/if}
				</section>

				<section class="card">
					<h2>Users</h2>
					{#if data.users.length === 0}
						<p class="muted small">No accounts.</p>
					{:else}
						<ul class="rows">
							{#each data.users as u (u.username)}
								<li class="row">
									<span class="rt">{u.username}</span>
									<span class="tag" class:behind={u.version < data.latest}>v{u.version}</span>
								</li>
							{/each}
						</ul>
					{/if}
				</section>
			{/if}
			</div>
			<i class="fade bottom pgfade" class:on={cues.more} aria-hidden="true"></i>
		</div>
	</div>
{/if}

<style>
	.page { display: flex; flex-direction: column; gap: 16px; flex: 1; min-height: 0; }
	.head h1 { margin: 0; }
	.sub { margin: 4px 0 0; }
	.small { font-size: var(--fs-sm); }
	/* the header stays put and only the body scrolls, same as the feedback page */
	.bodywrap { position: relative; display: flex; flex-direction: column; flex: 1; min-height: 0; }
	.fade { position: absolute; left: 0; right: 0; height: 28px; pointer-events: none; opacity: 0; transition: opacity 0.2s ease; }
	.fade.on { opacity: 1; }
	.fade.top { top: 0; background: linear-gradient(to bottom, var(--bg), transparent); }
	.fade.bottom { bottom: 0; background: linear-gradient(to top, var(--bg), transparent); }
	.scroller { display: flex; flex-direction: column; gap: 12px; flex: 1; min-height: 0; overflow-y: auto; }
	h2 { margin: 0 0 8px; font-size: 1rem; }
	.form { display: flex; flex-direction: column; gap: 10px; }
	.form h2 { margin: 0; }
	.form input,
	.form textarea {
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
		.form input, .form textarea { font-size: 1rem; }
	}
	.acts { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
	.rows { list-style: none; margin: 0; padding: 0; }
	.row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 6px 0; border-top: 1px solid var(--border); }
	.row:first-child { border-top: 0; }
	.rt { flex: 1; min-width: 0; overflow-wrap: anywhere; }
	.tag { font-size: var(--fs-xs); padding: 2px 9px; border-radius: 999px; border: 1px solid var(--border); color: var(--text-2); }
	.tag.behind { color: var(--warn); border-color: color-mix(in srgb, var(--warn) 45%, var(--border)); }
	.btn.del { color: var(--bad); }
	.btn.del:hover:not(:disabled) { background: var(--bad); color: var(--accent-text); border-color: var(--bad); }
</style>
