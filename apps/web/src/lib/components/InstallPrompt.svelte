<script module lang="ts">
	// per page load, the shell can remount without the app being reopened
	let counted = false;
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { backOut, cubicIn } from 'svelte/easing';
	import { replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import HandoffQr from '$lib/components/HandoffQr.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Incog from '$lib/components/Incog.svelte';
	import InstallArrow from '$lib/components/InstallArrow.svelte';
	import Sheet from '$lib/components/Sheet.svelte';
	import { courseGrade, fmtGrade, fmtPts, prettyCourse, visibleCourses } from '$lib/derive';
	import { haptic } from '$lib/haptics';
	import {
		detectPlatform,
		districtDay,
		installAuto,
		installDue,
		installGuide,
		isInstalled,
		missedDue,
		nextEvening,
		phoneDue,
		type InstallPromptEvent,
		type PhoneTrigger,
		type StepIcon
	} from '$lib/install';
	import { ms } from '$lib/motion';
	import { trackPhone, trackPopup } from '$lib/analytics';
	import { app } from '$lib/state.svelte';
	import { showToast } from '$lib/toast.svelte';

	type Stash = Window & { __skylightInstall?: InstallPromptEvent | null };

	const DELAY_MS = 8000;
	const RETRY_MS = 3000;
	const LOCK_MS = 3000;
	const MISSED_MS = 8000;
	const SIGNED_IN_WAIT_MS = 7 * 86_400_000;
	const SAMPLE = { course: 'AP Biology', item: 'Unit 3 Test', pts: '46/50', grade: 94, seed: 'sample' };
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
	let locked = $state(false);
	let pending = $state<PhoneTrigger | null>(null);
	let wantGuide = $state(false);
	let lockTimer: ReturnType<typeof setTimeout> | undefined;

	const alerts = $derived(!app.demo && app.serverMode && app.features.backgroundSync && !!app.features.pushPublicKey);
	const guide = $derived(installGuide(plat, !!native, alerts));
	const mobile = plat.os === 'iphone' || plat.os === 'android' || plat.os === 'ipad';
	const arrow = $derived(mobile && landscape.current ? guide.landscape : guide.arrow);
	const actionable = $derived(guide.kind === 'native' || guide.kind === 'browser');
	const ready = $derived(app.ready && app.meChecked && !!app.snapshot && !app.demo && !app.signingIn);
	const phonePad = $derived(
		`4px 20px calc(${arrow?.edge === 'bottom' ? 76 : 20}px + env(safe-area-inset-bottom, 0px))`
	);

	const latest = $derived.by(() => {
		const snap = app.snapshot;
		if (!snap) return SAMPLE;
		let best: { course: string; item: string; pts: string; grade: number | null; seed: string; due: string } | null = null;
		for (const c of visibleCourses(snap))
			for (const [per, p] of Object.entries(c.periods))
				for (const a of p.assignments) {
					if (a.earned == null || a.possible == null || a.noCount || !a.dueDate || (best && a.dueDate <= best.due)) continue;
					const pts = `${fmtPts(a.earned)}/${fmtPts(a.possible)}`;
					best = { course: prettyCourse(c.name), item: a.name, pts, grade: courseGrade(c, per), seed: c.id, due: a.dueDate };
				}
		return best ?? SAMPLE;
	});

	const busy = (): boolean => !!document.querySelector('[role="dialog"][aria-modal="true"]');
	const due = (): boolean => installAuto(plat) && installDue(app.installMemo(), Date.now(), mobile, app.phoneInstallUntil);
	const phoneOk = (): boolean => !mobile && !isInstalled() && app.serverMode && !app.demo && app.pushDevices === 0;
	const deskDue = (why: PhoneTrigger): boolean => phoneOk() && phoneDue(app.installMemo(), Date.now(), why);

	onMount(() => {
		const onPrompt = (e: Event) => {
			e.preventDefault();
			native = e as InstallPromptEvent;
			(window as Stash).__skylightInstall = native;
		};
		const onInstalled = () => {
			(window as Stash).__skylightInstall = null;
			native = null;
			const m = app.installMemo();
			if (mobile && !m.sentInstalled) trackPhone('installed');
			app.saveInstallMemo({ ...m, done: true, sentInstalled: m.sentInstalled || mobile });
			open = false;
			haptic('success');
			showToast('Skylight is installed.');
		};
		window.addEventListener('beforeinstallprompt', onPrompt);
		window.addEventListener('appinstalled', onInstalled);
		return () => {
			clearTimeout(lockTimer);
			window.removeEventListener('beforeinstallprompt', onPrompt);
			window.removeEventListener('appinstalled', onInstalled);
		};
	});

	function show(asked = false) {
		manual = asked;
		clearTimeout(lockTimer);
		locked = !asked && !mobile;
		if (locked) lockTimer = setTimeout(() => (locked = false), LOCK_MS);
		if (!mobile) trackPhone('prompt-shown');
		open = true;
	}

	function missed() {
		app.saveInstallMemo({ ...app.installMemo(), missedDay: districtDay(Date.now()) });
		showToast('This would have been a notification on your phone.', 'ok', {
			action: { label: 'Set it up', run: () => show(true) },
			life: MISSED_MS
		});
	}

	$effect(() => {
		if (!ready || counted) return;
		counted = true;
		const m = app.installMemo();
		const inst = isInstalled();
		if (mobile && inst && !m.sentInstalled) trackPhone('installed');
		app.saveInstallMemo({ ...m, opens: m.opens + 1, done: m.done || inst, sentInstalled: m.sentInstalled || (mobile && inst) });
		if (!mobile && deskDue('open')) pending = 'open';
	});

	let gradesSeen = 0;
	$effect(() => {
		const at = app.gradesAt;
		if (!at || at === gradesSeen || !ready || mobile) return;
		gradesSeen = at;
		if (!phoneOk() || open) return;
		if (deskDue('grades') && app.popupFree) pending = 'grades';
		else if (missedDue(app.installMemo(), Date.now())) missed();
	});

	$effect(() => {
		if (!ready || open) return;
		const why = pending;
		if (mobile ? isInstalled() || !due() : !why) return;
		const ok = (): boolean => (why ? deskDue(why) : due());
		let waited = false;
		let t = setTimeout(function check() {
			if (!ok()) return void (pending = null);
			if (app.popupSpent) {
				pending = null;
				if (why === 'grades' && missedDue(app.installMemo(), Date.now())) missed();
				return;
			}
			if (busy() || !app.popupFree) {
				waited = true;
				t = setTimeout(check, RETRY_MS);
				return;
			}
			if (waited) {
				waited = false;
				t = setTimeout(check, DELAY_MS);
				return;
			}
			if (!app.claimPopup('install')) return;
			const now = Date.now();
			pending = null;
			app.saveInstallMemo({ ...app.installMemo(), at: now, ...(why ? { shownDay: districtDay(now) } : {}) });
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

	$effect(() => {
		if (!mobile || page.url.hash !== '#install') return;
		replaceState(location.pathname + location.search, page.state);
		if (!isInstalled()) wantGuide = true;
	});

	$effect(() => {
		if (!wantGuide || !app.ready || open || busy() || !app.claimPopup('install', true)) return;
		wantGuide = false;
		show(true);
	});

	$effect(() => {
		if (!mobile || !app.ready || app.installMemo().sentPush || typeof Notification === 'undefined') return;
		void app.pushDevices;
		if (Notification.permission !== 'granted') return;
		void navigator.serviceWorker
			?.getRegistration()
			.then((reg) => reg?.pushManager.getSubscription())
			.then((sub) => {
				if (!sub || app.installMemo().sentPush) return;
				trackPhone('push-on');
				app.saveInstallMemo({ ...app.installMemo(), sentPush: true });
			})
			.catch(() => {});
	});

	function hide() {
		if (!open) return;
		clearTimeout(lockTimer);
		locked = false;
		open = false;
		app.releasePopup('install');
	}
	function close() {
		if (!open || locked) return;
		trackPopup('install', 'dismiss');
		hide();
	}
	function never() {
		trackPopup('install', 'never');
		app.saveInstallMemo({ ...app.installMemo(), done: true });
		hide();
	}
	function signedIn() {
		app.phoneUsed = true;
		app.saveInstallMemo({ ...app.installMemo(), snooze: Date.now() + SIGNED_IN_WAIT_MS });
	}
	// five days moves it to another part of the week (a school night becomes a weekend), long enough not to nag
	const CLOSE_DAYS = 5;

	function snooze() {
		trackPopup('install', 'dismiss');
		app.saveInstallMemo({ ...app.installMemo(), snooze: nextEvening(Date.now(), CLOSE_DAYS) });
		hide();
	}

	async function install() {
		const e = native;
		if (!e) return;
		haptic('tap');
		trackPopup('install', 'act');
		hide();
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

	async function copyLink() {
		trackPopup('install', 'act');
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

{#if open && !mobile}
	<Sheet onclose={() => !locked && snooze()} labelledby="inst-title" describedby="inst-lede" z={41} backMs={240} gap="16px" width="440px" maxh="min(94vh, 760px)" enter={pop} leave={away} {locked}>
		<div class="head">
			<div class="ht">
				<span class="app"><img src="/app/icons/icon-192.png" alt="" width="18" height="18" />Skylight has a phone app</span>
				<h2 id="inst-title">Want to stop checking your grades?</h2>
			</div>
			<button class="close" class:locked type="button" onclick={close} disabled={locked} aria-label="Close" style:--lock="{ms(LOCK_MS)}ms">
				{#if locked}
					<svg class="ring" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="16.5" pathLength="100" /></svg>
				{/if}
				<Icon name="x" size={18} />
			</button>
		</div>
		<div class="lock" aria-hidden="true">
			<div class="note" data-ig class:incog={app.incognito}>
				<img class="ico" src="/app/icons/icon-192.png" alt="" width="34" height="34" />
				<div class="nt">
					<div class="nl"><strong>{latest.course}</strong><span class="faint">now</span></div>
					<div class="nb">
						{latest.item}: <Incog seed={`${latest.seed}|pts`} has={false}>{latest.pts}</Incog>{#if latest.grade != null}, class grade <Incog seed={latest.seed} dp={0}>{fmtGrade(latest.grade)}</Incog>{/if}
					</div>
				</div>
			</div>
		</div>
		<p class="lede" id="inst-lede">Get the Skylight app on your phone and it tells you the second a grade posts. Scan this with your phone's camera, no password needed.</p>
		<HandoffQr onused={signedIn} />
		<div class="row">
			{#if manual}
				<button class="btn primary" type="button" onclick={() => hide()}>Close</button>
			{:else}
				<button class="btn" type="button" onclick={snooze}>Close</button>
			{/if}
		</div>
		<button class="never" type="button" onclick={never}>Don't remind me again</button>
	</Sheet>
{:else if open}
	<Sheet onclose={close} labelledby="inst-title" describedby="inst-lede" z={41} backMs={240} gap="14px" enter={pop} leave={away} {phonePad}>
		<div class="head">
			<img class="logo" src="/app/icons/icon-192.png" alt="" width="40" height="40" />
			<h2 id="inst-title">Install Skylight as an app</h2>
			<button class="close" type="button" onclick={close} aria-label="Close"><Icon name="x" size={18} /></button>
		</div>
		<ul class="perks" id="inst-lede">
			{#if alerts}
				<li><Icon name="bell" size={17} /><span>You get notifications for new grades, missing work, attendance and inbox messages.</span></li>
			{/if}
			<li><span>It's built for phones first and opens like any other app.</span></li>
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
		<div class="actions">
			{#if guide.kind === 'native'}
				<button class="btn primary" type="button" onclick={install}>Install</button>
			{:else if guide.kind === 'browser'}
				<button class="btn primary" type="button" onclick={copyLink}>Copy link</button>
			{/if}
			<button class={['btn', !actionable && 'primary']} type="button" onclick={close}>{manual ? 'Close' : 'Remind me later'}</button>
		</div>
		{#if !manual}
			<button class="never" type="button" onclick={never}>Don't remind me again</button>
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
	.close:hover:not(:disabled) { color: var(--text); }
	.close { position: relative; }
	.close:disabled { cursor: default; color: var(--text-3); }
	.ring { position: absolute; inset: -3px; width: calc(100% + 6px); height: calc(100% + 6px); transform: rotate(-90deg); pointer-events: none; }
	.ring circle { fill: none; stroke: var(--text-3); stroke-width: 1.5; stroke-dasharray: 100; stroke-dashoffset: 0; animation: drain var(--lock) linear forwards; }
	@keyframes drain { to { stroke-dashoffset: 100; } }
	.lock {
		display: flex;
		justify-content: center;
		padding: 22px 16px;
		background: linear-gradient(160deg, var(--surface-2), var(--bg));
		border: 1px solid var(--border);
		border-radius: var(--radius);
	}
	.note {
		display: flex;
		align-items: flex-start;
		gap: 10px;
		width: 100%;
		max-width: 320px;
		padding: 10px 12px;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 16px;
		box-shadow: var(--shadow);
		text-align: left;
	}
	.ico { flex: none; width: 34px; height: 34px; border-radius: 8px; }
	.nt { min-width: 0; flex: 1; }
	.nl { display: flex; justify-content: space-between; gap: 8px; font-size: var(--fs-sm); }
	.nl strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.nb { font-size: var(--fs-sm); line-height: 1.4; color: var(--text-2); }
	.row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
	.row .btn { padding: 11px 12px; }
	.perks { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
	.perks li { display: flex; align-items: flex-start; gap: 10px; line-height: 1.5; }
	.perks :global(svg) { flex: none; margin-top: 3px; color: var(--text-2); }
	h3 { margin: 4px 0 -6px; font-size: 0.95rem; font-weight: 600; }
	.lede { margin: 0; line-height: 1.55; }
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
	.never {
		align-self: center;
		min-height: 28px;
		margin-top: -6px;
		padding: 0 8px;
		background: none;
		border: 0;
		color: var(--text-3);
		font: inherit;
		font-size: 0.7rem;
		text-decoration: underline;
		cursor: pointer;
	}
	@media (max-width: 760px) {
		.close { display: none; }
	}
	.ht { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
	.app { display: inline-flex; align-items: center; gap: 7px; font-size: var(--fs-sm); font-weight: 600; color: var(--text-2); }
	.app img { border-radius: 5px; }
</style>
