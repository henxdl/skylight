<script lang="ts">
	// persistent feedback trigger + popup, mounted once in +layout.svelte
	import { tick } from 'svelte';
	import { page } from '$app/state';
	import { backOut } from 'svelte/easing';
	import { fade } from 'svelte/transition';
	import { FEEDBACK_CATEGORIES, FEEDBACK_MAX_LENGTH } from '@skylight/core';
	import Icon from '$lib/components/Icon.svelte';
	import { ms } from '$lib/motion';
	import { appPath } from '$lib/site';
	import { app, apiCall } from '$lib/state.svelte';

	// the app shell's top-right corner is empty, the marketing header isn't
	const inApp = $derived(appPath(page.url).startsWith('/app'));

	// scaleY leads scaleX so it squashes into place, backOut overshoots for the bounce
	function squish(_node: Element, { duration = 400 }: { duration?: number } = {}) {
		return {
			duration: ms(duration),
			easing: backOut,
			css: (t: number) => {
				const sy = 0.55 + 0.45 * t;
				const sx = 0.82 + 0.18 * t;
				return `transform: scale(${sx.toFixed(3)}, ${sy.toFixed(3)}); opacity: ${Math.min(t * 2.5, 1)}`;
			}
		};
	}

	type Cat = (typeof FEEDBACK_CATEGORIES)[number];
	const labels: Record<Cat, string> = { bug: 'Bug', idea: 'Idea', other: 'Other' };

	let open = $state(false);
	let category = $state<Cat>('idea');
	let text = $state('');
	let anon = $state(false);
	let busy = $state(false);
	let err = $state('');
	let sent = $state(false);
	const ok = $derived(text.trim().length > 0 && !busy);
	const note = $derived(
		!app.account
			? 'Guests always send anonymously. Only your message, its category and the time are kept. No account, username or IP address is saved with it.'
			: anon
				? 'Kept without any link to you: no account ID, username or IP address. Only the message, its category and the time. Anything you write in the message is kept too.'
				: 'Kept with your account ID so the admin can see your username and reply to you. Your IP address is not saved. Deleting your account turns this into an anonymous message.'
	);

	let panel = $state<HTMLDivElement | null>(null);
	let opener: HTMLElement | null = null;

	function show(e: MouseEvent) {
		opener = e.currentTarget as HTMLElement;
		open = true;
		sent = false;
		err = '';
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
		if (!ok) return;
		busy = true;
		err = '';
		try {
			await apiCall('POST', '/app/api/feedback', {
				message: text,
				category,
				anonymous: app.account ? anon : true
			});
			text = '';
			category = 'idea';
			anon = false;
			sent = true;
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
	onclick={show}
	aria-label="Send feedback"
	title="Send feedback"
>
	<Icon name="message" size={16} />
	<span>Feedback</span>
</button>

{#if open}
	<div class="popup-backdrop" role="presentation" aria-hidden="true" onclick={close} transition:fade={{ duration: ms(200) }}></div>
	<div class="wrap">
		<div
			class="panel popup-surface"
			role="dialog"
			aria-modal="true"
			aria-labelledby="feedback-popup-title"
			bind:this={panel}
			tabindex="-1"
			transition:squish={{ duration: ms(420) }}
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

			{#if sent}
				<p class="sent">Thanks, your feedback was sent.</p>
				<div class="actions"><button class="btn primary" type="button" onclick={close}>Close</button></div>
			{:else}
				<form
					class="form"
					onsubmit={(e) => {
						e.preventDefault();
						void send();
					}}
				>
					<label class="field">
						<span class="l">Category</span>
						<select bind:value={category} disabled={busy}>
							{#each FEEDBACK_CATEGORIES as c (c)}
								<option value={c}>{labels[c]}</option>
							{/each}
						</select>
					</label>
					<label class="field">
						<span class="l">
							Message <em>{text.length}/{FEEDBACK_MAX_LENGTH}</em>
						</span>
						<textarea
							bind:value={text}
							rows="5"
							maxlength={FEEDBACK_MAX_LENGTH}
							required
							disabled={busy}
							aria-describedby="feedback-note"
						></textarea>
					</label>
					{#if app.account}
						<label class="check">
							<input type="checkbox" bind:checked={anon} disabled={busy} aria-describedby="feedback-note" />
							<span>Send anonymously</span>
						</label>
					{/if}
					<p id="feedback-note" class="faint fine note">{note}</p>
					{#if err}<p class="err" role="alert">{err}</p>{/if}
					<div class="actions">
						<button class="btn primary" type="submit" disabled={!ok}
							>{busy ? 'Sending…' : 'Send feedback'}</button
						>
					</div>
				</form>
			{/if}
		</div>
	</div>
{/if}

<style>
	.trigger {
		position: fixed;
		/* clears the landing page's sticky 62px header, .inApp takes the empty corner instead */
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
			transform 0.4s cubic-bezier(0.3, 1.8, 0.4, 1);
	}
	.trigger.inApp { top: 16px; }
	.trigger:hover,
	.trigger:focus-visible {
		color: var(--text);
		border-color: var(--text-3);
		/* squash-and-stretch, same overshoot feel as the popup's entrance */
		transform: scale(1.05, 0.94);
	}
	/* icon only until hovered, max-width animates cleanly where width: auto can't; same bezier on every property to stay in lockstep */
	.trigger span {
		max-width: 0;
		margin-left: 0;
		opacity: 0;
		white-space: nowrap;
		overflow: hidden;
		transition:
			max-width 0.45s cubic-bezier(0.3, 1.8, 0.4, 1),
			margin-left 0.45s cubic-bezier(0.3, 1.8, 0.4, 1),
			opacity 0.25s ease;
	}
	.trigger:hover span,
	.trigger:focus-visible span { max-width: 70px; margin-left: 6px; opacity: 1; }
	@media (max-width: 700px) {
		.trigger { top: 60px; right: 10px; }
		.trigger.inApp { top: 60px; }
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
		max-height: min(85vh, 640px);
		display: flex;
		flex-direction: column;
		padding: 20px 22px;
		overflow-y: auto;
	}
	.panel:focus-visible { outline: 2px solid var(--text-3); outline-offset: 3px; }
	.head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
	}
	h2 { margin: 0; font-size: 1.1rem; }
	.head p { margin: 3px 0 0; font-size: 0.85rem; }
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
	.close:hover { color: var(--text); }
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
	.field select,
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
	.check {
		display: flex;
		align-items: center;
		gap: 9px;
		font-size: 0.92rem;
	}
	.note { margin: -4px 0 0; }
	.err {
		margin: 0;
		color: var(--bad);
		font-size: 0.85rem;
	}
	.sent { margin: 16px 0 0; color: var(--text-2); }
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		margin-top: 2px;
	}
</style>
