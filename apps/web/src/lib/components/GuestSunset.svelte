<script lang="ts">
	// asks a signed-in guest to turn the session into an account with browser-only login
	import { tick } from 'svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { dropGuestToken, readGuestToken } from '$lib/guestToken';
	import { layer } from '$lib/layers';
	import { apiCall, app, ApiError, type Account } from '$lib/state.svelte';
	import { showToast } from '$lib/toast.svelte';

	const KEY = 'skylight:guest-sunset';
	const MIN_PW = 8;
	const LATER_MS = 3 * 86_400_000;

	let done = $state(snoozed());
	let busy = $state(false);
	let err = $state('');
	let code = $state<string | null>(null);
	let askPw = $state(false);
	let pw = $state('');

	const eligible = $derived(
		!done &&
			!app.demo &&
			!app.account &&
			app.hasCredentials &&
			!!app.snapshot &&
			app.guestCredentials() != null &&
			readGuestToken() != null
	);
	const open = $derived(eligible && app.popup === 'sunset');
	$effect(() => {
		if (eligible && app.popup !== 'sunset') app.claimPopup('sunset');
		else if (!eligible) app.releasePopup('sunset');
	});

	let panel = $state<HTMLDivElement | null>(null);
	let pwEl = $state<HTMLInputElement | null>(null);
	let opener: HTMLElement | null = null;

	// 'never', or the time it may show again
	function snoozed(): boolean {
		try {
			const v = localStorage.getItem(KEY);
			return v === 'never' || (v != null && Date.now() < Number(v));
		} catch {
			return false;
		}
	}

	function close(never = false) {
		if (busy) return;
		done = true;
		try {
			localStorage.setItem(KEY, never ? 'never' : String(Date.now() + LATER_MS));
		} catch {
			/* blocked; it still stays hidden for this page load */
		}
		opener?.focus();
		opener = null;
	}

	async function convert() {
		const creds = app.guestCredentials();
		const guestToken = readGuestToken();
		if (!creds || !guestToken) return;
		if (askPw && pw.length < MIN_PW) {
			err = `Use at least ${MIN_PW} characters.`;
			code = null;
			return;
		}
		busy = true;
		err = '';
		code = null;
		try {
			const r = await apiCall<{ user: Account }>('POST', '/app/api/auth/convert', {
				guestToken,
				skyward: creds,
				// browser-only login needs the two passwords to match, so a separate one stores it encrypted
				localLogin: !askPw,
				...(askPw ? { password: pw } : {})
			});
			if (!askPw) app.keepLocalLogin(creds);
			dropGuestToken();
			done = true;
			opener = null;
			await app.adoptAccount(r.user, { keep: true });
			showToast(askPw ? 'Your account is ready.' : 'Your account is ready. Your Skyward login stays in this browser.');
		} catch (e) {
			const c = e instanceof ApiError ? e.code : undefined;
			if (c === 'weak-password') {
				askPw = true;
				await tick();
				pwEl?.focus();
			} else if (c === 'skyward-taken') {
				code = c;
				err = 'You already have an account. Sign in instead.';
			} else if (c === 'username-taken') {
				code = c;
				err = 'That Skylight username is taken. Pick another one on the sign-up page.';
			} else {
				err = e instanceof Error ? e.message : 'Something went wrong. Try again.';
			}
		} finally {
			busy = false;
		}
	}

	$effect(() => {
		if (open) return layer(() => close());
	});

	$effect(() => {
		if (!open) return;
		// counts as seen the moment it shows, so a reload doesn't bring it straight back
		try {
			if (localStorage.getItem(KEY) !== 'never') localStorage.setItem(KEY, String(Date.now() + LATER_MS));
		} catch {
			/* blocked; it shows again next load */
		}
		opener = document.activeElement as HTMLElement | null;
		void tick().then(() => panel?.focus());
	});
</script>

{#if open}
	<Sheet
		bind:panel
		onclose={() => close()}
		locked={busy}
		labelledby="sunset-title"
		describedby="sunset-desc"
	>
		<div class="head">
			<h2 id="sunset-title">Guest mode is going away</h2>
			<button class="close" type="button" disabled={busy} onclick={() => close()} aria-label="Close"
				><Icon name="x" size={18} /></button
			>
		</div>
		<p class="muted" id="sunset-desc">
			Guest mode asks for your Skyward login every visit, and your history doesn't follow you to
			other devices. An account with browser-only login is just as private, since your Skyward login
			stays only in this browser. Grade alerts need the server to keep your login, which you can
			switch on later in Settings.
		</p>
		<form
			onsubmit={(e) => {
				e.preventDefault();
				void convert();
			}}
		>
			{#if askPw}
				<label class="pw">
					<span>Pick a Skylight password, 8+ characters</span>
					<input
						type="password"
						autocomplete="new-password"
						minlength={MIN_PW}
						bind:value={pw}
						bind:this={pwEl}
						disabled={busy}
					/>
				</label>
			{/if}
			<p class="err" aria-live="polite">
				{#if err}
					{err}
					{#if code === 'skyward-taken'}<a href="/app/login" onclick={() => close()}>Sign in</a>{/if}
					{#if code === 'username-taken'}<a href="/app/signup" onclick={() => close()}>Sign up</a>{/if}
				{/if}
			</p>
			<div class="actions">
				<button class="btn" type="button" disabled={busy} onclick={() => close()}>Remind me later</button>
				<button class="btn primary" type="submit" disabled={busy} aria-busy={busy}>
					{#if busy}<span class="spinner" aria-hidden="true"></span>{/if}
					Make an account
				</button>
			</div>
			<button class="linkbtn never" type="button" disabled={busy} onclick={() => close(true)}>Don't remind me again</button>
		</form>
	</Sheet>
{/if}

<style>
	.never { display: block; margin: 12px 0 0 auto; font-size: 0.8rem; color: var(--text-3); }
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
	#sunset-desc {
		margin: 8px 0 0;
		font-size: 0.9rem;
		line-height: 1.5;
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
	.close:hover:not(:disabled) {
		color: var(--text);
	}
	.pw {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin-top: 14px;
		font-size: 0.85rem;
	}
	.pw span {
		color: var(--text-2);
	}
	/* ios safari zooms into any input under 16px */
	.pw input { font-size: max(16px, 1rem); }
	.err {
		margin: 10px 0 0;
		font-size: 0.85rem;
		color: var(--bad);
	}
	.err:empty {
		margin: 0;
	}
	.err a {
		color: inherit;
		text-decoration: underline;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		margin-top: 16px;
		flex-wrap: wrap;
	}
	.actions .btn {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		padding: 8px 14px;
		font-size: 0.88rem;
	}
	@media (max-width: 760px) {
		.close {
			display: none;
		}
	}
</style>
