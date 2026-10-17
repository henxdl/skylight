<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	// persistent trigger + popup mounted once in +layout.svelte, a faster way in than settings
	import { tick } from 'svelte';
	import { page } from '$app/state';
	import { cubicIn } from 'svelte/easing';
	import { fade, scale } from 'svelte/transition';
	import { FEEDBACK_CATEGORIES, FEEDBACK_MAX_IMAGES, FEEDBACK_MAX_LENGTH } from '@skylight/core';
	import Icon from '$lib/components/Icon.svelte';
	import Select from '$lib/components/Select.svelte';
	import { IMAGE_ACCEPT, prepareImage, type PreparedImage } from '$lib/feedbackImage';
	import { readGuestToken } from '$lib/guestToken';
	import { ms, reducedMotion } from '$lib/motion';
	import { appPath } from '$lib/site';
	import { app, apiCall } from '$lib/state.svelte';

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
	let err = $state('');
	let sent = $state(false);
	// each carries a key so the thumbnails animate individually
	let images = $state<(PreparedImage & { key: number })[]>([]);
	let prepping = $state(0);
	let dragging = $state(false);
	let fileInput = $state<HTMLInputElement | null>(null);
	let imgKey = 0;
	const canSend = $derived(text.trim().length > 0 && !busy && prepping === 0);
	const note = $derived(
		(app.account
			? 'Kept with your account.'
			: 'Sent with your Skyward username so the Skylight team can reply, and replies show up here in guest mode. No IP address is saved.') +
			' Images attached to feedback are kept with the message and only the Skylight team can see them.'
	);

	async function addFiles(files: File[]) {
		const picked = files.filter((f) => f.type.startsWith('image/'));
		if (picked.length === 0) return;
		err = '';
		for (const f of picked) {
			if (images.length + prepping >= FEEDBACK_MAX_IMAGES) {
				err = `You can attach up to ${FEEDBACK_MAX_IMAGES} images.`;
				break;
			}
			prepping++;
			try {
				images.push({ ...(await prepareImage(f)), key: ++imgKey });
			} catch (e) {
				err = e instanceof Error ? e.message : 'That image could not be attached.';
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
		err = '';
		dragging = false;
		void tick().then(() => panel?.focus());
	}
	function close() {
		open = false;
		opener?.focus();
		opener = null;
	}
	function onKeydown(e: KeyboardEvent) {
		if (open && e.key === 'Escape') close();
	}

	async function send() {
		if (!canSend) return;
		busy = true;
		err = '';
		try {
			// guests prove who they are with the token from their last sync, no token means no guest sign-in yet
			const guestToken = app.account ? null : readGuestToken();
			if (!app.account && !guestToken) throw new Error('Sign in, or sign in as a guest, to send feedback.');
			await apiCall('POST', '/app/api/feedback', {
				message: text,
				category,
				images: images.map((i) => ({ mime: i.mime, data: i.data })),
				...(guestToken ? { guestToken } : {})
			});
			text = '';
			images = [];
			category = 'idea';
			await showSent();
		} catch (e) {
			err = e instanceof Error ? e.message : 'Could not send feedback. Try again.';
		} finally {
			busy = false;
		}
	}
</script>

<svelte:window onkeydown={onKeydown} />

<button
	class="trigger"
	class:inApp
	type="button"
	onclick={openPopup}
	aria-label="Send feedback"
	title="Send feedback"
>
	<Icon name="message" size={16} />
	<span>Feedback</span>
</button>

{#if open}
	<div class="popup-backdrop" aria-hidden="true" onclick={close} transition:fade={{ duration: ms(320) }}></div>
	<!-- the wrap covers the backdrop, so a click on its own padding is the outside click -->
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -- escape closes it from the window keydown -->
	<div class="wrap" onclick={(e) => e.target === e.currentTarget && close()}>
		<div
			class="panel popup-surface"
			role="dialog"
			aria-modal="true"
			aria-labelledby="feedback-popup-title"
			bind:this={panel}
			tabindex="-1"
			in:squish={{ duration: 640 }}
				out:squishOut={{ duration: 240 }}
		>
			<div class="head">
				<div>
					<h2 id="feedback-popup-title">Send feedback</h2>
					<p class="muted">A bug, an idea, or anything else you want the admin to read.</p>
				</div>
				<button class="close" type="button" onclick={close} aria-label="Close"
					><Icon name="x" size={18} /></button
				>
			</div>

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
					<div class="actions"><button class="btn primary" type="button" onclick={close}>Close</button></div>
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
					{#if err}<p class="err" role="alert">{err}</p>{/if}
					<div class="actions">
						<button class="btn primary" type="submit" disabled={!canSend}
							>{busy ? 'Sending…' : 'Send feedback'}</button
						>
					</div>
				</form>
			{/if}
			</div>
		</div>
	</div>
{/if}

<style>
	.trigger {
		position: fixed;
		/* clears the 62px sticky header on marketing pages, .inApp has an empty corner */
		top: 70px;
		right: 14px;
		z-index: 10;
		display: inline-flex;
		align-items: center;
		height: 34px;
		padding: 0 9px;
		border-radius: 999px;
		background: var(--surface);
		border: 1px solid var(--border);
		color: var(--text-2);
		font-size: 0.8rem;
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
	@media (max-width: 700px) {
		.trigger {
			top: 60px;
			right: 10px;
		}
		.trigger.inApp {
			top: 60px;
		}
	}

	.wrap {
		position: fixed;
		inset: 0;
		z-index: 40;
		display: grid;
		place-items: center;
		padding: 24px;
	}
	.panel {
		width: min(440px, 100%);
		/* small dialogs size to their content under one shared cap, only the big sheets get a fixed height */
		max-height: min(85vh, 640px);
		display: flex;
		flex-direction: column;
		padding: 20px 22px;
		overflow-y: auto;
	}
	.panel:focus-visible {
		outline: 2px solid var(--text-3);
		outline-offset: 3px;
	}
	.head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
	}
	h2 {
		margin: 0;
		font-size: 1.1rem;
	}
	.head p {
		margin: 3px 0 0;
		font-size: 0.85rem;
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
		font-size: 0.82rem;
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
		border-radius: 10px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		font: inherit;
		resize: vertical;
	}
	.form.dragging {
		outline: 2px dashed var(--text-3);
		outline-offset: 4px;
		border-radius: 10px;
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
		border-radius: 8px;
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
	.cnt { margin-left: auto; }
	.note {
		margin: -4px 0 0;
	}
	.err {
		margin: 0;
		color: var(--bad);
		font-size: 0.85rem;
	}
	.swap {
		position: relative;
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
	/* same phone cap as the bottom sheets */
	@media (max-width: 760px) {
		.panel { max-height: min(85dvh, calc(100dvh - 146px)); }
	}
</style>
