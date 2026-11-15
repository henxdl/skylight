<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { showToast } from '$lib/toast.svelte';
	import { onMount, tick } from 'svelte';
	import { fade, fly } from 'svelte/transition';
	import type { BodyBlock, MessageAttachment, MessageDetail, SkywardMessage } from '@skylight/core';
	import Avatar from '$lib/components/Avatar.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { dayLabel } from '$lib/derive';
	import { downloadAttachment, linkLabel, plainName, tidyBody } from '$lib/inbox';
	import { bezier } from '$lib/marketing/phonePose';
	import { ms } from '$lib/motion';
	import { scrollCues } from '$lib/scrollCues.svelte';

	let {
		head,
		detail = null,
		error = '',
		scroll = true,
		onretry,
		onclose,
		fail,
		focus = false
	}: {
		head: SkywardMessage;
		detail?: MessageDetail | null;
		error?: string;
		scroll?: boolean;
		onretry: () => void;
		onclose?: () => void;
		fail: (e: unknown) => string;
		focus?: boolean;
	} = $props();

	const PUSH = bezier(0.32, 0.72, 0, 1);
	const WHO_LINE = 40;

	let el = $state<HTMLDivElement | null>(null);
	let title = $state<HTMLHeadingElement | null>(null);
	onMount(() => {
		if (focus) title?.focus({ preventScroll: true });
	});
	const cues = scrollCues(() => el);

	let showWho = $state(false);
	let whoAnim: Animation | null = null;
	let showRest = $state(false);
	let fetching = $state<string | null>(null);
	let saved = $state<string[]>([]);

	const at = $derived(head.at ?? detail?.at ?? null);
	const parts = $derived(tidyBody(detail?.blocks ?? []));
	const who = $derived([detail?.to && `To ${detail.to}`, detail?.cc && `Cc ${detail.cc}`].filter(Boolean).join(' · '));

	function fmtDay(iso: string): string {
		const lab = dayLabel(iso.slice(0, 10));
		const d = new Date(iso);
		const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
		if (lab === 'Today' || lab === 'Yesterday') return `${lab} at ${time}`;
		const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
		if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
		return `${d.toLocaleDateString(undefined, opts)} at ${time}`;
	}

	// the wrapped text stays until it has folded, the one-line ellipsis would leave a blank box
	async function toggleWho(e: MouseEvent) {
		const span = (e.currentTarget as HTMLElement).firstElementChild as HTMLElement;
		const from = span.offsetHeight;
		whoAnim?.cancel();
		const closing = showWho;
		const opts = { duration: ms(260), easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
		if (closing) {
			whoAnim = span.animate({ height: [`${from}px`, getComputedStyle(span).lineHeight] }, opts);
			await whoAnim.finished.catch(() => {});
			if (whoAnim.playState === 'finished') showWho = false;
			return;
		}
		showWho = true;
		await tick();
		whoAnim = span.animate({ height: [`${from}px`, `${span.offsetHeight}px`] }, opts);
	}

	async function download(a: MessageAttachment) {
		if (fetching) return;
		fetching = a.id;
		try {
			await downloadAttachment(a);
			if (!saved.includes(a.id)) saved.push(a.id);
		} catch (e) {
			const txt = fail(e);
			if (txt) showToast(txt, 'error');
		} finally {
			fetching = null;
		}
	}
</script>

<!-- parsed data only, upstream markup never reaches the page -->
{#snippet body(blocks: BodyBlock[])}
	{#each blocks as b, i (i)}
		{#if b.t === 'p' || b.t === 'h'}
			<svelte:element this={b.t === 'h' ? 'h3' : 'p'} class="para">
				{#each b.runs as r, j (j)}
					{#if r.href}
						<a class:b={r.b} class:i={r.i} href={r.href} target="_blank" rel="noopener noreferrer">{linkLabel(r.text, r.href)}</a>
					{:else}
						<span class:b={r.b} class:i={r.i} class:u={r.u}>{r.text}</span>
					{/if}
				{/each}
			</svelte:element>
		{:else if b.t === 'ul' || b.t === 'ol'}
			<svelte:element this={b.t}>
				{#each b.items as it, j (j)}
					<li>{@render body(it)}</li>
				{/each}
			</svelte:element>
		{:else if b.t === 'quote'}
			<blockquote>{@render body(b.blocks)}</blockquote>
		{:else}
			<div class="gap" role="separator"></div>
		{/if}
	{/each}
{/snippet}

{#snippet letter()}
	<article class="msg" aria-label={head.subject || 'Message'}>
		<h2 tabindex="-1" bind:this={title}>{head.subject || 'No subject'}</h2>
		{#if head.highPriority}<p class="tag">High priority</p>{/if}
		<div class="hdr">
			<Avatar name={plainName(head.from)} size={36} />
			<span class="from">{head.from || 'Unknown sender'}</span>
			{#if at}<time datetime={at}>{fmtDay(at)}</time>{/if}
			<div class="who">
				{#if who}
					{#if who.length > WHO_LINE}
						<button type="button" class="reveal" class:open={showWho} aria-expanded={showWho} in:fade={{ duration: ms(160) }} onclick={toggleWho}>
							<span>{who}</span>
						</button>
					{:else}
						<span in:fade={{ duration: ms(160) }}>{who}</span>
					{/if}
				{/if}
			</div>
		</div>

		{#if detail}
			<div in:fly={{ y: 10, duration: ms(280), easing: PUSH }}>
				<div class="text">{@render body(parts.main)}</div>
				{#if !parts.main.length}<p class="note">This message has no text.</p>{/if}
				{#if parts.rest.length}
					<button type="button" class="link rest" aria-expanded={showRest} onclick={() => (showRest = !showRest)}>
						{showRest ? 'Hide the rest' : 'Show the rest'}
					</button>
					{#if showRest}
						<div class="text quiet" in:fade={{ duration: ms(160) }}>{@render body(parts.rest)}</div>
					{/if}
				{/if}
				{#if detail.images}
					<p class="note">{detail.images === 1 ? 'An image was' : `${detail.images} images were`} left out. Open the message in Skyward to see {detail.images === 1 ? 'it' : 'them'}.</p>
				{/if}

				{#if detail.attachments.length}
					<ul class="files" aria-label="Attachments">
						{#each detail.attachments as a (a.id)}
							{@const busy = fetching === a.id}
							{@const done = saved.includes(a.id)}
							<li>
								<button type="button" class="file" disabled={!!fetching} aria-busy={busy} onclick={() => download(a)}>
									<span class="tile" aria-hidden="true">
										<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
											<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5" />
										</svg>
									</span>
									<span class="fmeta">
										<span class="fname">{a.name}</span>
										<span class="fsize">{busy ? 'Downloading' : done ? 'Downloaded' : (a.size ?? 'Attachment')}</span>
									</span>
									<span class="state" aria-hidden="true">
										{#if busy}
											<i class="spinner"></i>
										{:else if done}
											<Icon name="check" size={15} />
										{:else}
											<span class="down"><Icon name="arrow" size={15} /></span>
										{/if}
									</span>
								</button>
							</li>
						{/each}
					</ul>
				{/if}
			</div>
		{:else if error}
			<div class="oops" role="alert">
				<span>{error}</span>
				<button type="button" class="link" onclick={onretry}>Try again</button>
			</div>
		{:else}
			<div class="wait" aria-busy="true" aria-label="Loading message">
				<i class="skeleton"></i><i class="skeleton"></i><i class="skeleton"></i><i class="skeleton"></i>
			</div>
		{/if}
	</article>
{/snippet}

{#if scroll}
	<div class="holder">
		<i class="fade top pgfade" class:on={cues.past} aria-hidden="true"></i>
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div class="scroll edges" class:fdt={cues.past} class:fdb={cues.more} tabindex="0" bind:this={el}>{@render letter()}</div>
		<i class="fade bottom pgfade" class:on={cues.more} aria-hidden="true"></i>
		{#if onclose}
			<button type="button" class="x" aria-label="Close message" onclick={onclose}><Icon name="x" size={15} /></button>
		{/if}
	</div>
{:else}
	{@render letter()}
{/if}

<style>
	.holder { position: relative; height: 100%; }
	.x { position: absolute; top: 10px; right: 10px; z-index: 3; display: grid; place-items: center; width: 30px; height: 30px; padding: 0; border: 1px solid var(--border); border-radius: 999px; background: var(--surface-2); color: var(--text-2); cursor: pointer; transition: color 0.2s ease, transform 0.2s ease; }
	.x:hover { color: var(--text); transform: scale(1.06); }
	.x:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
	.scroll { height: 100%; overflow-y: auto; overflow-x: hidden; padding: 24px 28px 32px; overscroll-behavior: contain; --fd-bh: 36px; }
	.scroll:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; border-radius: var(--radius); }
	.fade { position: absolute; left: 0; right: 0; z-index: 2; pointer-events: none; opacity: 0; transition: opacity 0.2s ease; }
	.fade.on { opacity: 1; }
	.fade.top { top: 0; height: 28px; background: linear-gradient(to bottom, var(--surface), transparent); }
	.fade.bottom { bottom: 0; height: 36px; background: linear-gradient(to bottom, transparent, var(--surface)); }

	.msg { max-width: 65ch; margin: 0 auto; font-size: var(--fs-base); }
	h2:focus { outline: none; }
	h2:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 4px; }
	h2 { margin: 0; padding-right: 32px; font-size: var(--fs-lg); font-weight: 650; line-height: 1.3; letter-spacing: var(--ls-lg); overflow-wrap: anywhere; }
	.tag { display: inline-block; margin: 8px 0 0; padding: 2px 8px; border-radius: 999px; background: var(--surface-2); color: var(--text-2); font-size: var(--fs-xs); }

	.hdr { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; column-gap: 12px; align-items: baseline; margin-top: 16px; }
	.hdr :global(.avatar) { grid-row: 1 / span 2; align-self: center; }
	.from { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-weight: 600; }
	time { font-size: var(--fs-xs); color: var(--text-3); white-space: nowrap; }
	.who { grid-column: 2 / -1; min-width: 0; min-height: 1.25rem; font-size: var(--fs-xs); line-height: 1.25rem; color: var(--text-3); }
	.who > span { display: block; overflow-wrap: anywhere; }
	.reveal { display: block; width: 100%; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; transition: color 0.2s ease; }
	.reveal span { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
	.reveal.open span { white-space: normal; overflow-wrap: anywhere; overflow: hidden; }
	@media (hover: hover) {
		.reveal:hover { color: var(--text-2); }
	}
	.reveal:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 4px; }

	.text { margin-top: 20px; line-height: 1.65; overflow-wrap: anywhere; }
	.text.quiet { margin-top: 12px; color: var(--text-2); font-size: var(--fs-sm); }
	.text :global(.para) { margin: 0 0 0.85em; white-space: pre-line; font: inherit; }
	.text :global(h3.para) { margin-top: 1.2em; font-weight: 600; }
	.text > :global(:first-child) { margin-top: 0; }
	.text > :global(:last-child), .text :global(li > :last-child), .text :global(blockquote > :last-child) { margin-bottom: 0; }
	.text :global(ul), .text :global(ol) { margin: 0 0 0.85em; padding-left: 1.3em; }
	.text :global(li) { padding-left: 2px; margin-bottom: 0.3em; }
	.text :global(li::marker) { color: var(--text-3); }
	.text :global(blockquote) { margin: 0 0 0.85em; padding: 10px 14px; border-radius: 10px; background: var(--surface-2); color: var(--text-2); font-size: var(--fs-sm); }
	.text :global(.gap) { height: 1em; }
	.text :global(a) { color: inherit; text-decoration: underline; text-decoration-color: var(--text-3); text-decoration-thickness: 1px; text-underline-offset: 3px; transition: text-decoration-color 0.2s ease; }
	.text :global(a:hover) { text-decoration-color: currentColor; }
	.text :global(a:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 3px; }
	.text :global(.b) { font-weight: 650; }
	.text :global(.i) { font-style: italic; }
	.text :global(.u) { text-decoration: underline; text-underline-offset: 3px; }

	.link { padding: 0; border: 0; background: none; color: var(--text-2); font: inherit; font-size: var(--fs-sm); text-decoration: underline; text-decoration-color: var(--text-3); text-underline-offset: 3px; cursor: pointer; white-space: nowrap; }
	.link:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
	.rest { display: block; margin-top: 14px; }
	.note { margin: 12px 0 0; font-size: var(--fs-xs); color: var(--text-3); }
	.oops { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 20px; font-size: var(--fs-sm); color: var(--bad); }

	.wait { display: flex; flex-direction: column; gap: 12px; margin-top: 24px; animation: wait 0.2s ease 0.25s both; }
	@keyframes wait { from { opacity: 0; } to { opacity: 1; } }
	.wait i { display: block; height: 11px; }
	.wait i:nth-child(1) { width: 92%; }
	.wait i:nth-child(2) { width: 84%; }
	.wait i:nth-child(3) { width: 96%; }
	.wait i:nth-child(4) { width: 58%; }

	.files { list-style: none; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(220px, 100%), 1fr)); gap: 8px; margin: 22px 0 0; padding: 0; }
	.file { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px 12px 8px 8px; border: 1px solid var(--border); border-radius: 12px; background: none; color: var(--text); font: inherit; text-align: left; cursor: pointer; transition: background-color 0.2s ease, transform 0.25s cubic-bezier(0.3, 1.4, 0.5, 1); }
	@media (hover: hover) {
		.file:hover:not(:disabled) { background: var(--surface-2); }
	}
	.file:active:not(:disabled) { transform: scale(0.985); }
	.file:disabled { cursor: default; }
	.file:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
	.tile { display: grid; place-items: center; flex: none; width: 34px; height: 34px; border-radius: 9px; background: var(--surface-2); color: var(--text-2); }
	.fmeta { flex: 1 1 auto; display: flex; flex-direction: column; min-width: 0; }
	.fname { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: var(--fs-sm); font-weight: 500; }
	.fsize { font-size: var(--fs-xs); color: var(--text-3); }
	.state { display: grid; place-items: center; flex: none; width: 18px; height: 18px; color: var(--text-3); }
	.state .spinner { width: 14px; height: 14px; }
	.down { display: grid; transform: rotate(90deg); }
</style>
