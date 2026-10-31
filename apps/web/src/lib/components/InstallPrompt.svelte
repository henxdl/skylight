<script module lang="ts">
	// per page load, the shell can remount without the app being reopened
	let counted = false;
</script>

<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { backOut, cubicIn } from 'svelte/easing';
	import Icon from '$lib/components/Icon.svelte';
	import InstallArrow from '$lib/components/InstallArrow.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { haptic } from '$lib/haptics';
	import {
		detectPlatform,
		installAuto,
		installDue,
		installGuide,
		isInstalled,
		type InstallPromptEvent,
		type StepIcon
	} from '$lib/install';
	import { ms } from '$lib/motion';
	import { appHref } from '$lib/site';
	import { app } from '$lib/state.svelte';
	import { showToast } from '$lib/toast.svelte';

	type Stash = Window & { __skylightInstall?: InstallPromptEvent | null };

	const DELAY_MS = 8000;
	const RETRY_MS = 3000;
	const GLYPHS: Record<StepIcon, string> = {
		share: 'M12 15V4m0 0L8 8m4-4 4 4M7 11H6a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7a1 1 0 0 0-1-1h-1',
		dots: 'M5 12h.01M12 12h.01M19 12h.01',
		kebab: 'M12 5h.01M12 12h.01M12 19h.01',
		bars: 'M4 7h16M4 12h16M4 17h10',
		add: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm7 4v8m-4-4h8',
		more: 'M6 9l6 6 6-6'
	};

	const plat = detectPlatform({ ua: navigator.userAgent, touch: navigator.maxTouchPoints });
	const landscape = new MediaQuery('(orientation: landscape)', false);
	const phone = new MediaQuery('(max-width: 760px)', false);

	let native = $state.raw<InstallPromptEvent | null>((window as Stash).__skylightInstall ?? null);
	let open = $state(false);
	let manual = $state(false);
	let panel = $state<HTMLDivElement | null>(null);
	let sent = $state<'flag' | 'addr' | null>(null);
	let sending = $state(false);
	let sentEl = $state<HTMLParagraphElement | null>(null);
	let opener: HTMLElement | null = null;

	const alerts = $derived(!app.demo && app.serverMode && app.features.backgroundSync && !!app.features.pushPublicKey);
	const guide = $derived(installGuide(plat, !!native, alerts));
	const mobile = plat.os === 'iphone' || plat.os === 'android' || plat.os === 'ipad';
	const arrow = $derived(mobile && landscape.current ? guide.landscape : guide.arrow);
	const actionable = $derived(guide.kind === 'native' || guide.kind === 'browser');
	const ready = $derived(app.ready && app.meChecked && !!app.snapshot && !app.demo && !app.signingIn);
	const phonePad = $derived(
		`4px 20px calc(${arrow?.edge === 'bottom' ? 76 : 20}px + env(safe-area-inset-bottom, 0px))`
	);

	const busy = (): boolean =>
		app.tutorialOpen || app.whatsNewOpen || !!document.querySelector('[role="dialog"][aria-modal="true"]');
	const due = (): boolean => installAuto(plat) && installDue(app.installMemo(), Date.now(), mobile, app.phoneInstallUntil);

	function phoneAddr(): string {
		const h = appHref(location.host, '/app');
		return (h.startsWith('/') ? location.host + h : h).replace(/^https?:\/\//, '').replace(/\/$/, '');
	}

	onMount(() => {
		const onPrompt = (e: Event) => {
			e.preventDefault();
			native = e as InstallPromptEvent;
			(window as Stash).__skylightInstall = native;
		};
		const onInstalled = () => {
			(window as Stash).__skylightInstall = null;
			native = null;
			app.saveInstallMemo({ ...app.installMemo(), done: true });
			open = false;
			haptic('success');
			showToast('Skylight is installed.');
		};
		window.addEventListener('beforeinstallprompt', onPrompt);
		window.addEventListener('appinstalled', onInstalled);
		return () => {
			window.removeEventListener('beforeinstallprompt', onPrompt);
			window.removeEventListener('appinstalled', onInstalled);
		};
	});

	function show(asked = false) {
		manual = asked;
		sent = null;
		opener = document.activeElement as HTMLElement | null;
		open = true;
		void tick().then(() => panel?.focus());
	}

	$effect(() => {
		if (!ready || counted) return;
		counted = true;
		const m = app.installMemo();
		app.saveInstallMemo({ ...m, opens: m.opens + 1, done: m.done || isInstalled() });
	});

	$effect(() => {
		if (!ready || open || isInstalled() || !due()) return;
		let waited = false;
		let t = setTimeout(function check() {
			if (!due()) return;
			if (busy()) {
				waited = true;
				t = setTimeout(check, RETRY_MS);
				return;
			}
			if (waited) {
				waited = false;
				t = setTimeout(check, DELAY_MS);
				return;
			}
			app.saveInstallMemo({ ...app.installMemo(), at: Date.now() });
			if (mobile && app.phoneInstallUntil != null) app.setPhoneInstall(false).catch(() => {});
			show();
		}, DELAY_MS);
		return () => clearTimeout(t);
	});

	$effect(() => {
		if (!app.installAsked) return;
		app.installAsked = false;
		show(true);
	});

	function close() {
		if (!open) return;
		open = false;
		opener?.focus();
		opener = null;
	}
	function never() {
		app.saveInstallMemo({ ...app.installMemo(), done: true });
		close();
	}
	function onKeydown(e: KeyboardEvent) {
		if (open && e.key === 'Escape') close();
	}

	async function install() {
		const e = native;
		if (!e) return;
		haptic('tap');
		close();
		try {
			await e.prompt();
			const { outcome } = await e.userChoice;
			if (outcome === 'accepted') app.saveInstallMemo({ ...app.installMemo(), done: true });
		} catch {
			/* already used or refused by the browser, the menu steps are still there */
		}
		(window as Stash).__skylightInstall = null;
		native = null;
	}

	async function onPhone() {
		haptic('tap');
		if (app.serverMode) {
			sending = true;
			try {
				await app.setPhoneInstall(true);
				sent = 'flag';
			} catch {
				showToast("Couldn't save that. Try again in a moment.", 'error');
			} finally {
				sending = false;
			}
		} else {
			sent = 'addr';
		}
		if (sent) void tick().then(() => sentEl?.focus());
	}

	async function copyLink() {
		try {
			await navigator.clipboard.writeText(location.href);
			showToast('Link copied.');
		} catch {
			showToast("Couldn't copy the link. Copy it from the address bar.", 'error');
		}
	}

	function pop(_node: Element) {
		return {
			duration: ms(380),
			easing: backOut,
			css: (t: number, u: number) => `opacity: ${Math.min(1, t * 2)}; transform: translateY(${u * 22}px) scale(${0.88 + 0.12 * t})`
		};
	}
	function away(_node: Element) {
		return {
			duration: ms(200),
			easing: cubicIn,
			css: (t: number, u: number) => `opacity: ${t}; transform: translateY(${u * 10}px) scale(${0.96 + 0.04 * t})`
		};
	}
</script>

<svelte:window onkeydown={onKeydown} />

{#if open}
	<Sheet bind:panel onclose={close} labelledby="inst-title" describedby="inst-lede" z={41} backMs={240} gap="14px" enter={pop} leave={away} {phonePad}>
		<div class="head">
			<img class="logo" src="/app/icons/icon-192.png" alt="" width="40" height="40" />
			<h2 id="inst-title">Did you know Skylight has a desktop and a mobile app?</h2>
			<button class="close" type="button" onclick={close} aria-label="Close"><Icon name="x" size={18} /></button>
		</div>
		<ul class="perks" id="inst-lede">
			{#if alerts}
				<li><Icon name="bell" size={17} /><span>You get notifications for new grades, missing work, attendance and inbox messages.</span></li>
			{/if}
			<li><Icon name="spark" size={17} /><span>It's built for phones first and opens like any other app.</span></li>
		</ul>
		<h3>{guide.title}</h3>
		<p class="lede">{guide.lede}</p>
		{#if guide.steps.length}
			<ol class="steps">
				{#each guide.steps as s, i (i)}
					<li>
						<span class="n">{i + 1}</span>
						<span class="txt"
							>{s.lead} {#if s.icon}<svg class="gl" viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d={GLYPHS[s.icon]} /></svg>{/if}<strong>{s.mark}</strong>{s.tail ?? '.'}</span
						>
					</li>
				{/each}
			</ol>
		{/if}
		{#if guide.note}<p class="muted note">{guide.note}</p>{/if}
		{#if sent}
			<p class="sent" tabindex="-1" bind:this={sentEl}>
				{#if sent === 'flag'}
					Open Skylight on your phone in the next 30 minutes and it will offer to install.
				{:else}
					Open <strong>{phoneAddr()}</strong> on your phone and install it from there.
				{/if}
			</p>
		{/if}
		<div class="actions">
			{#if guide.kind === 'native'}
				<button class="btn primary" type="button" onclick={install}>Install</button>
			{:else if guide.kind === 'browser'}
				<button class="btn primary" type="button" onclick={copyLink}>Copy link</button>
			{/if}
			{#if !mobile && !sent}
				<button class={['btn', !actionable && 'primary']} type="button" onclick={onPhone} disabled={sending}>Get it on my phone</button>
			{/if}
			<button class={['btn', !actionable && (mobile || sent) && 'primary']} type="button" onclick={close}>{manual ? 'Close' : 'Remind me later'}</button>
		</div>
		{#if !manual}
			<details class="more">
				<summary>More options</summary>
				<button class="never" type="button" onclick={never}>Don't remind me again</button>
			</details>
		{/if}
	</Sheet>
	{#if arrow && (phone.current || arrow.edge === 'top')}
		<InstallArrow spot={arrow} />
	{/if}
{/if}

<style>
	.head { display: flex; align-items: center; gap: 12px; }
	.logo { flex: none; width: 40px; height: 40px; border-radius: 10px; }
	h2 { flex: 1; min-width: 0; margin: 0; font-size: 1.05rem; line-height: 1.3; }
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
		transition: color 0.2s ease;
	}
	.close:hover { color: var(--text); }
	.perks { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
	.perks li { display: flex; align-items: flex-start; gap: 10px; line-height: 1.5; }
	.perks :global(svg) { flex: none; margin-top: 3px; color: var(--text-2); }
	h3 { margin: 4px 0 -6px; font-size: 0.95rem; font-weight: 600; }
	.lede { margin: 0; line-height: 1.55; }
	.sent { margin: 0; padding: 10px 12px; background: var(--surface-2); border: 1px solid var(--border); border-radius: var(--radius); line-height: 1.5; }
	.sent:focus { outline: none; }
	.steps { display: flex; flex-direction: column; gap: 10px; margin: 0; padding: 0; list-style: none; }
	.steps li { display: flex; align-items: flex-start; gap: 10px; }
	.n {
		display: grid;
		place-items: center;
		flex: none;
		width: 24px;
		height: 24px;
		border-radius: 999px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		color: var(--text-2);
		font-size: var(--fs-xs);
		font-weight: 600;
	}
	.txt { min-width: 0; line-height: 1.5; }
	.gl {
		display: inline-block;
		vertical-align: -3px;
		margin-right: 4px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.9;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.note { margin: 0; font-size: 0.85rem; line-height: 1.5; }
	.actions { margin-top: auto; display: flex; flex-direction: column; gap: 8px; }
	.actions .btn { width: 100%; padding: 13px 16px; font-size: 1rem; }
	.more { text-align: center; color: var(--text-3); font-size: var(--fs-xs); }
	.more summary { cursor: pointer; width: fit-content; margin: 0 auto; padding: 2px 6px; }
	.never {
		margin-top: 4px;
		padding: 2px 6px;
		background: none;
		border: 0;
		color: var(--text-2);
		font: inherit;
		text-decoration: underline;
		cursor: pointer;
	}
	@media (max-width: 760px) {
		.close { display: none; }
	}
</style>
