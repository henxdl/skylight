<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	// persistent trigger + popup mounted once in +layout.svelte, a faster way in than settings
	import { showToast } from '$lib/toast.svelte';
	import { tick } from 'svelte';
	import { page } from '$app/state';
	import { cubicIn } from 'svelte/easing';
	import { fade, scale } from 'svelte/transition';
	import { FEEDBACK_CATEGORIES, FEEDBACK_MAX_IMAGES, FEEDBACK_MAX_LENGTH } from '@skylight/core';
	import Icon from '$lib/components/Icon.svelte';
	import Select from '$lib/components/Select.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { IMAGE_ACCEPT, prepareImage, type PreparedImage } from '$lib/feedbackImage';
	import { ms, reducedMotion } from '$lib/motion';
	import { appPath } from '$lib/site';
	import { trackPopup } from '$lib/analytics';
	import { app, apiCall, errText } from '$lib/state.svelte';

	// app shell has nothing in the top-right so the trigger sits at the corner,
	// (site) pages keep it lower to clear the sticky header
	const inApp = $derived(appPath(page.url).startsWith('/app'));

	// damped spring (1 - e^-kt on both axes) so it rings past 1 twice, a single backOut can't
	const spring = (t: number): number => (t >= 1 ? 1 : 1 - Math.exp(-6 * t) * Math.cos(t * Math.PI * 2.5));

	// scaleY leads scaleX so it squashes into place, the exit is a quick ease so it doesn't wobble out
	function squish(_node: Element, { duration = 640 }: { duration?: number } = {}) {
		return {
			duration: ms(duration),
			easing: spring,
			css: (t: number) => {
				const sy = 0.6 + 0.4 * t;
				const sx = 0.85 + 0.15 * t;
				const y = (1 - t) * 18;
				return `transform: translateY(${y.toFixed(2)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)}); opacity: ${Math.min(Math.max(t, 0) * 3, 1)}`;
			}
		};
	}
	function squishOut(_node: Element, { duration = 240 }: { duration?: number } = {}) {
		return {
			duration: ms(duration),
			easing: cubicIn,
			css: (t: number) => `transform: translateY(${((1 - t) * 8).toFixed(2)}px) scale(${(0.94 + 0.06 * t).toFixed(4)}); opacity: ${t}`
		};
	}

	type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];
	const feedbackLabels: Record<FeedbackCategory, string> = { bug: 'Bug', idea: 'Idea', other: 'Other' };

	const categoryOptions = FEEDBACK_CATEGORIES.map((c) => ({ value: c, label: feedbackLabels[c] }));

	let open = $state(false);
	let category = $state<FeedbackCategory>('idea');
	let text = $state('');
	let busy = $state(false);
	let sent = $state(false);
	let doneBtn = $state<HTMLButtonElement | null>(null);
	// each carries a key so the thumbnails animate individually
	let images = $state<(PreparedImage & { key: number })[]>([]);
	let prepping = $state(0);
	let dragging = $state(false);
	let fileInput = $state<HTMLInputElement | null>(null);
	let imgKey = 0;
	const canSend = $derived(text.trim().length > 0 && !busy && prepping === 0);
	const DRAFT = 'skylight:feedback-draft';

	function loadDraft(): void {
		try {
			const d = JSON.parse(localStorage.getItem(DRAFT) ?? 'null') as { category?: unknown; text?: unknown } | null;
			if (typeof d?.text === 'string') text = d.text.slice(0, FEEDBACK_MAX_LENGTH);
			const c = FEEDBACK_CATEGORIES.find((x) => x === d?.category);
			if (c) category = c;
		} catch {
			/* blocked or not JSON, start blank */
		}
	}

	function saveDraft(d: { category: FeedbackCategory; text: string }): void {
		try {
			if (d.text.trim()) localStorage.setItem(DRAFT, JSON.stringify(d));
			else localStorage.removeItem(DRAFT);
		} catch {
			/* blocked or full, the draft just won't survive a reload */
		}
	}

	$effect(() => {
		const d = { category, text };
		if (!open || sent) return;
		const t = setTimeout(() => saveDraft(d), 300);
		return () => clearTimeout(t);
	});
	const note =
		'Kept with your account. Images attached to feedback are kept with the message and only the Skylight team can see them.';

	async function addFiles(files: File[]) {
		const picked = files.filter((f) => f.type.startsWith('image/'));
		if (picked.length === 0) return;
		for (const f of picked) {
			if (images.length + prepping >= FEEDBACK_MAX_IMAGES) {
				showToast(`You can attach up to ${FEEDBACK_MAX_IMAGES} images.`, 'error');
				break;
			}
			prepping++;
			try {
				images.push({ ...(await prepareImage(f)), key: ++imgKey });
			} catch (e) {
				showToast(e instanceof Error ? e.message : 'That image could not be attached.', 'error');
			} finally {
				prepping--;
			}
		}
	}
	const dataUrl = (i: PreparedImage): string => `data:${i.mime};base64,${i.data}`;
	function onPaste(e: ClipboardEvent) {
		const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
		if (files.length === 0) return;
		e.preventDefault();
		void addFiles(files);
	}
	function onDrop(e: DragEvent) {
		e.preventDefault();
		dragging = false;
		if (!busy) void addFiles([...(e.dataTransfer?.files ?? [])]);
	}
	function onDragOver(e: DragEvent) {
		if (!e.dataTransfer?.types.includes('Files')) return;
		e.preventDefault();
		dragging = true;
	}

	let panel = $state<HTMLDivElement | null>(null);
	// the form and the thanks line trade places inside .swap, whose height is pinned while it eases to the new content
	let swap = $state<HTMLDivElement | null>(null);
	let sentEl = $state<HTMLDivElement | null>(null);
	let swapH = $state<number | null>(null);

	// leaves the flow so the height pin alone sizes the box while it fades
	function paneOut(node: Element) {
		const el = node as HTMLElement;
		el.style.position = 'absolute';
		el.style.top = '0';
		el.style.left = '0';
		el.style.width = `${el.offsetWidth}px`;
		return { duration: ms(160), css: (t: number) => `opacity: ${t}` };
	}
	async function showSent() {
		if (!swap || reducedMotion()) {
			sent = true;
			return;
		}
		swapH = swap.offsetHeight;
		sent = true;
		await tick();
		await new Promise((r) => requestAnimationFrame(r));
		swapH = sentEl?.offsetHeight ?? null;
	}
	let opener: HTMLElement | null = null;

	function openPopup(e: MouseEvent) {
		opener = e.currentTarget as HTMLElement;
		open = true;
		sent = false;
		loadDraft();
		dragging = false;
		void tick().then(() => panel?.focus());
	}
	function close() {
		if (!sent) {
			trackPopup('feedback', 'dismiss');
			saveDraft({ category, text });
		}
		open = false;
		opener?.focus();
		opener = null;
	}

	async function send() {
		if (!canSend) return;
		busy = true;
		try {
			await apiCall('POST', '/app/api/feedback', {
				message: text,
				category,
				images: images.map((i) => ({ mime: i.mime, data: i.data }))
			});
			trackPopup('feedback', 'act');
			text = '';
			images = [];
			category = 'idea';
			saveDraft({ category, text });
			await showSent();
			await tick();
			doneBtn?.focus();
		} catch (e) {
			showToast(errText(e, 'Could not send feedback. Try again.'), 'error');
		} finally {
			busy = false;
		}
	}
</script>

{#if app.account}
	<button
		class="trigger"
		class:inApp
		data-corner="feedback"
		type="button"
		onclick={openPopup}
		aria-label="Send feedback"
		title="Send feedback"
	>
		<Icon name="message" size={16} />
		<span>Feedback</span>
	</button>
{/if}

{#if open && app.account}
	<Sheet bind:panel onclose={close} labelledby="feedback-popup-title" backMs={320} enter={squish} leave={squishOut}>
		<div class="head">
			<div>
				<h2 id="feedback-popup-title">Send feedback</h2>
				<p class="muted">A bug, an idea, or anything else you want the Skylight team to read.</p>
			</div>
			<button class="close" type="button" onclick={close} aria-label="Close"
				><Icon name="x" size={18} /></button
			>
		</div>

		<p class="vh" role="status">{sent ? 'Your feedback was sent.' : ''}</p>
		<div
			class="swap"
			bind:this={swap}
			style:height={swapH == null ? null : `${swapH}px`}
			style:transition-duration="{ms(420)}ms"
			ontransitionend={(e) => e.propertyName === 'height' && (swapH = null)}
		>
		{#if sent}
			<div class="pane" bind:this={sentEl} in:fade={{ duration: ms(240), delay: ms(140) }} out:paneOut>
				<p class="sent">Thanks, your feedback was sent.</p>
				<div class="actions"><button class="btn primary" type="button" onclick={close} bind:this={doneBtn}>Close</button></div>
			</div>
		{:else}
			<form
				class="form pane"
				class:dragging
				ondragover={onDragOver}
				ondragleave={(e) => e.currentTarget === e.target && (dragging = false)}
				ondrop={onDrop}
				out:paneOut
				in:fade={{ duration: ms(200) }}
				onsubmit={(e) => {
					e.preventDefault();
					void send();
				}}
			>
				<label class="field">
					<span class="l">Category</span>
					<Select bind:value={category} options={categoryOptions} disabled={busy} label="Category" />
				</label>
				<label class="field">
					<span class="l">
						Message <em>{text.length}/{FEEDBACK_MAX_LENGTH}</em>
					</span>
					<textarea
						bind:value={text}
						rows="5"
					onpaste={onPaste}
						maxlength={FEEDBACK_MAX_LENGTH}
						required
						disabled={busy}
						aria-describedby="feedback-note"
					></textarea>
				</label>
				<div class="atts">
					<input
						bind:this={fileInput}
						class="file"
						type="file"
						accept={IMAGE_ACCEPT}
						multiple
						tabindex="-1"
						onchange={(e) => {
							void addFiles([...(e.currentTarget.files ?? [])]);
							e.currentTarget.value = '';
						}}
					/>
					<button
						class="btn add"
						type="button"
						disabled={busy || images.length + prepping >= FEEDBACK_MAX_IMAGES}
						onclick={() => fileInput?.click()}
					>
						<Icon name="plus" size={14} />
						{prepping ? 'Adding…' : 'Add image'}
					</button>
					{#each images as im, i (im.key)}
						<div class="thumb" in:scale={{ start: 0.6, duration: ms(240) }} out:scale={{ start: 0.6, duration: ms(180) }}>
							<img src={dataUrl(im)} alt="Attachment {i + 1}" />
							<button
								class="rm"
								type="button"
								disabled={busy}
								aria-label="Remove image {i + 1}"
								onclick={() => (images = images.filter((x) => x.key !== im.key))}><Icon name="x" size={12} /></button
							>
						</div>
					{/each}
					<span class="faint fine cnt">{images.length}/{FEEDBACK_MAX_IMAGES}</span>
				</div>
				<p id="feedback-note" class="faint fine note">{note}</p>
				<div class="actions">
					<button class="btn primary" type="submit" disabled={!canSend}
						>{busy ? 'Sending…' : 'Send feedback'}</button
					>
				</div>
			</form>
		{/if}
		</div>
	</Sheet>
{/if}

<style>
	.trigger {
		position: fixed;
		/* clears the 62px sticky header on marketing pages, .inApp has an empty corner */
		top: 70px;
		right: calc(14px + 100% - 100vw);
		z-index: 10;
		display: inline-flex;
		align-items: center;
		height: 34px;
		padding: 0 9px;
		border-radius: 999px;
		background: var(--surface);
		border: 1px solid var(--border);
		color: var(--text-2);
		font-size: var(--fs-sm);
		font-weight: 500;
		box-shadow: var(--shadow);
		cursor: pointer;
		overflow: hidden;
		transition:
			color 0.2s ease,
			border-color 0.2s ease,
			transform 0.55s cubic-bezier(0.34, 1.7, 0.5, 1);
	}
	.trigger.inApp {
		top: 16px;
	}
	.trigger:hover,
	.trigger:focus-visible {
		color: var(--text);
		border-color: var(--text-3);
		/* squash-and-stretch as it grows, same overshoot as the popup entrance */
		transform: scale(1.05, 0.94);
	}
	/* icon only until hovered/focused, max-width animates since the label is auto,
	   same overshoot curve on every property so they stay in lockstep */
	.trigger span {
		max-width: 0;
		margin-left: 0;
		opacity: 0;
		white-space: nowrap;
		overflow: hidden;
		transition:
			max-width 0.6s cubic-bezier(0.34, 1.7, 0.5, 1),
			margin-left 0.6s cubic-bezier(0.34, 1.7, 0.5, 1),
			opacity 0.25s ease;
	}
	.trigger:hover span,
	.trigger:focus-visible span {
		max-width: 70px;
		margin-left: 6px;
		opacity: 1;
	}
	/* phones: icon-only square left of the incognito button, same 36px and 8px gap */
	@media (max-width: 760px) {
		.trigger,
		.trigger.inApp {
			top: calc(10px + env(safe-area-inset-top, 0px));
			right: 54px;
			width: 36px;
			height: 36px;
			padding: 0;
			justify-content: center;
		}
		.trigger span { display: none; }
	}

	.head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
	}
	h2 {
		margin: 0;
		font-size: var(--fs-md);
	}
	.head p {
		margin: 3px 0 0;
		font-size: var(--fs-sm);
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
	.form {
		display: flex;
		flex-direction: column;
		gap: 14px;
		align-items: stretch;
		margin-top: 16px;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: var(--fs-sm);
	}
	.field em {
		font-style: normal;
		color: var(--text-3);
		margin-left: 6px;
	}
	.field :global(.dd) {
		background: var(--surface-2);
		padding: 10px 12px;
	}
	.field textarea {
		width: 100%;
		padding: 10px 12px;
		border-radius: var(--radius-md);
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		font: inherit;
		resize: vertical;
	}
	.form.dragging {
		outline: 2px dashed var(--text-3);
		outline-offset: 4px;
		border-radius: var(--radius-md);
	}
	.atts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
	}
	.file { display: none; }
	.btn.add { display: inline-flex; align-items: center; gap: 6px; }
	.thumb {
		position: relative;
		width: 52px;
		height: 52px;
	}
	.thumb img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		border-radius: var(--radius-sm);
		border: 1px solid var(--border);
		display: block;
	}
	.rm {
		position: absolute;
		top: -6px;
		right: -6px;
		display: grid;
		place-items: center;
		width: 20px;
		height: 20px;
		padding: 0;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 999px;
		color: var(--text-2);
		cursor: pointer;
	}
	.rm:hover:not(:disabled) { color: var(--text); }
	/* 44px hit area around the small visible circle */
	.rm::before { content: ''; position: absolute; inset: -12px; }
	.vh {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	.cnt { margin-left: auto; }
	.note {
		margin: -4px 0 0;
	}
	.swap {
		position: relative;
		/* hidden overflow would let it shrink in the flex body and clip the form */
		flex: none;
		overflow: hidden;
		transition-property: height;
		transition-timing-function: cubic-bezier(0.2, 0.7, 0.2, 1);
	}
	.sent {
		margin: 16px 0 0;
		color: var(--text-2);
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		margin-top: 2px;
	}
	@media (max-width: 760px) {
		.close { display: none; }
	}
</style>
