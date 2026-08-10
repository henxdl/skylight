<script lang="ts">
	import { onMount } from 'svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { loadMotion, magnetic, rise } from '$lib/marketing/anim';
	import HeroStage from '$lib/marketing/HeroStage.svelte';
	import MockActivity from '$lib/marketing/MockActivity.svelte';
	import MockCourse from '$lib/marketing/MockCourse.svelte';
	import MockDashboard from '$lib/marketing/MockDashboard.svelte';
	import PhonePush from '$lib/marketing/PhonePush.svelte';
	import Seo from '$lib/marketing/Seo.svelte';
	import { REPO_URL } from '$lib/marketing/nav';
	import { page } from '$app/state';
	import { appHref } from '$lib/site';

	const appLink = (path: string) => appHref(page.url.host, path);

	const STEPS = [
		{
			eyebrow: 'Grades',
			title: 'Every class on one screen',
			body: 'Terms, exams and semester averages, recalculated from your own assignments so the number on screen matches what they add up to.'
		},
		{
			eyebrow: 'What-if',
			title: 'Change a score, see what happens',
			body: 'Edit an assignment, add one that has not happened yet, or drop one. Grades move with the real category weights. Ask what you need on the next test and it works backwards for you.'
		},
		{
			eyebrow: 'Activity',
			title: 'Know the moment it changes',
			body: 'A new grade becomes one line: the class, what posted, and that class average before and after. It lands in your feed, and on your phone if you want it there.'
		}
	];

	const TILES = [
		{
			icon: 'list' as const,
			title: 'Live gradebook',
			body: 'Every class, every term, ordered by the period you actually have it.'
		},
		{
			icon: 'plus' as const,
			title: 'What-if and solver',
			body: 'Try scores, then ask what you need to land where you want. It runs in your browser.'
		},
		{
			icon: 'gpa' as const,
			title: 'GPA and history',
			body: 'Ranked, cumulative and unweighted, with the courses behind them.'
		},
		{
			icon: 'calendar' as const,
			title: 'Attendance and schedule',
			body: 'Next to the grades they belong to, instead of four clicks away.'
		}
	];

	const TIERS = [
		{
			name: 'Guest',
			line: 'Nothing is saved.',
			body: 'No account. Your grades live in the tab and disappear when you close it.'
		},
		{
			name: 'Saved & encrypted',
			line: 'Locked to your password.',
			body: 'Encrypted with a key only your password opens. The server can read it while you are signed in, and not otherwise.'
		},
		{
			name: 'Background alerts',
			line: 'Opt in, with a trade.',
			body: 'To check while you are asleep, the server has to open the vault without you. It is the weaker setting, and it says so before you pick it.'
		}
	];

	let storyEl = $state<HTMLElement>();
	let activeStep = $state(0);

	onMount(() => {
		let dead = false;
		let revert: (() => void) | null = null;

		void loadMotion().then((m) => {
			const root = storyEl;
			if (dead || !m || !root) return;
			try {
				const ctx = m.gsap.context(() => {
					const panels = Array.from(root.querySelectorAll<HTMLElement>('[data-panel]'));
					const steps = Array.from(root.querySelectorAll<HTMLElement>('[data-step]'));
					if (panels.length === 0) return;

					m.gsap.set(panels.slice(1), { opacity: 0, y: 16 });

					const show = (i: number) => {
						activeStep = i;
						panels.forEach((p, n) =>
							m.gsap.to(p, {
								opacity: n === i ? 1 : 0,
								y: n === i ? 0 : 16,
								duration: 0.45,
								ease: 'power2.out',
								overwrite: 'auto'
							})
						);
					};

					steps.forEach((el, i) =>
						m.ScrollTrigger.create({
							trigger: el,
							start: 'top 62%',
							end: 'bottom 62%',
							onToggle: (self) => {
								if (self.isActive) show(i);
							}
						})
					);
				}, root);
				revert = () => ctx.revert();
			} catch {
				/* css already left panel one visible if gsap setup blows up */
			}
		});

		return () => {
			dead = true;
			revert?.();
		};
	});
</script>

<Seo
	title="Skylight: a better window for Skyward"
	description="Skylight is an independent grade manager for Plano ISD Skyward: live grades, what-if scores, GPA, attendance and an alert when something changes. You decide what gets stored."
	path="/"
/>

<section class="hero">
	<div class="wash" aria-hidden="true"></div>

	<div class="wrap herogrid">
		<div class="copy">
			<h1>A better window for Skyward.</h1>
			<p class="lede">
				Skylight signs in for you and lays your grades out properly. Everything current, a what-if
				calculator on every class, and a notification the moment something posts.
			</p>

			<div class="actions">
				<a class="btn primary lg" href={appLink('/app/login')} use:magnetic={{ strength: 0.2 }}>
					Open Skylight <Icon name="arrow" size={18} />
				</a>
				<a class="btn lg ghost" href={appLink('/app/guest')}>Continue as guest</a>
			</div>

			<p class="under">
				Your Skyward login is the account. No email, nothing to verify.
				<a class="u" href={appLink('/app/signup')}>Create an account</a>
			</p>
		</div>

		<div class="stagewrap"><HeroStage /></div>
	</div>
</section>

<section class="band plain">
	<div class="wrap">
		<div class="head" use:rise>
			<span class="eyebrow">What it does</span>
			<h2>Skyward has your grades. Skylight makes them readable.</h2>
			<p class="lede">Three screens do most of the work.</p>
		</div>

		<div class="story" bind:this={storyEl}>
			<div class="stickyside">
				<div class="panelbox">
					<div class="panel" data-panel="0"><MockDashboard /></div>
					<div class="panel" data-panel="1"><MockCourse /></div>
					<div class="panel" data-panel="2"><MockActivity /></div>
				</div>
				<ol class="pips" aria-hidden="true">
					{#each STEPS as s, i (s.title)}
						<li class:on={activeStep === i}></li>
					{/each}
				</ol>
			</div>

			<div class="steplist">
				{#each STEPS as s, i (s.title)}
					<article class="step" data-step={i} class:on={activeStep === i}>
						<span class="eyebrow">{s.eyebrow}</span>
						<h3>{s.title}</h3>
						<p>{s.body}</p>
					</article>
				{/each}
			</div>
		</div>
	</div>
</section>

<section class="band tint">
	<div class="wrap split">
		<div class="splitcopy" use:rise>
			<span class="eyebrow">Alerts</span>
			<h2>Hear it from your phone first</h2>
			<p class="lede">
				Skylight can watch for new grades in the background and send you the summary, with the app
				closed and the browser shut.
			</p>
			<ul class="ticks">
				<li>
					<Icon name="check" size={16} /> Reads "AP Calculus BC, 100 on Unit 2 Exam, 90.3 to 91.5"
				</li>
				<li><Icon name="check" size={16} /> Lives on your home screen, with nothing to download</li>
				<li><Icon name="check" size={16} /> Off until you switch it on</li>
			</ul>
			<div class="actions">
				<a class="btn" href="/features">All features <Icon name="arrow" size={16} /></a>
			</div>
		</div>
		<div class="splitart" use:rise={{ x: 24, y: 0 }}><PhonePush /></div>
	</div>
</section>

<section class="band">
	<div class="wrap">
		<div class="head" use:rise>
			<span class="eyebrow">Your call</span>
			<h2>Choose how much of this leaves your device</h2>
			<p class="lede">
				Three settings, switchable any time. Step back down and what was stored is deleted.
			</p>
		</div>

		<div class="tiles" use:rise={{ children: true, y: 22 }}>
			{#each TIERS as t (t.name)}
				<div class="card tile tier lift">
					<h3>{t.name}</h3>
					<p class="tline">{t.line}</p>
					<p>{t.body}</p>
				</div>
			{/each}
		</div>

		<p class="after" use:rise={{ y: 14 }}>
			More detail on all three: <a class="u" href="/security">how Skylight stores things</a>.
		</p>
	</div>
</section>

<section class="band tint">
	<div class="wrap">
		<div class="head" use:rise>
			<span class="eyebrow">In the app</span>
			<h2>Built for the thing you check twice a day</h2>
		</div>
		<div class="tiles" use:rise={{ children: true, y: 22 }}>
			{#each TILES as t (t.title)}
				<div class="card tile lift">
					<span class="ico"><Icon name={t.icon} size={19} /></span>
					<h3>{t.title}</h3>
					<p>{t.body}</p>
				</div>
			{/each}
		</div>
		<p class="after" use:rise={{ y: 14 }}>
			The code is open source on <a
				class="u"
				href={REPO_URL}
				target="_blank"
				rel="noopener noreferrer">GitHub</a
			>.
		</p>
	</div>
</section>

<section class="band cta">
	<div class="wrap" use:rise={{ y: 24 }}>
		<div class="ctacard card">
			<h2>Open it and look at your own numbers</h2>
			<p class="lede">
				Sign in with your Skyward login, or stay in guest mode and store nothing at all.
			</p>
			<div class="actions">
				<a class="btn primary lg" href={appLink('/app/login')} use:magnetic={{ strength: 0.2 }}>
					Open Skylight <Icon name="arrow" size={18} />
				</a>
				<a class="btn lg ghost" href={appLink('/app/guest')}>Continue as guest</a>
			</div>
		</div>
	</div>
</section>

<style>
	.hero {
		position: relative;
		overflow: clip;
		padding: clamp(36px, 6vw, 72px) 0 clamp(52px, 7vw, 84px);
	}
	.wash {
		position: absolute;
		inset: -30% -10% auto;
		height: 120%;
		z-index: 0;
		pointer-events: none;
		background: radial-gradient(
			42% 48% at 72% 34%,
			color-mix(in srgb, var(--good) 11%, transparent),
			transparent 72%
		);
	}

	.herogrid {
		position: relative;
		z-index: 1;
		display: grid;
		gap: clamp(34px, 5vw, 60px);
		align-items: center;
	}
	.copy {
		display: flex;
		flex-direction: column;
		gap: 18px;
		max-width: 44rem;
	}
	.copy h1 { margin: 0; max-width: 14ch; }
	.under { font-size: 0.88rem; color: var(--text-2); }
	.stagewrap { min-width: 0; }

	@media (min-width: 1000px) {
		.herogrid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
		.hero { padding-top: 60px; }
	}

	.story {
		display: grid;
		gap: clamp(24px, 4vw, 56px);
		align-items: start;
	}
	.stickyside {
		position: sticky;
		top: 78px;
		display: grid;
		gap: 14px;
		justify-items: center;
	}
	.panelbox {
		position: relative;
		width: 100%;
		min-height: 470px;
	}
	.panel {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		opacity: 0;
		pointer-events: none;
	}
	.panel:first-child {
		opacity: 1;
		pointer-events: auto;
	}
	.panel > :global(*) {
		width: 100%;
	}
	.pips {
		display: flex;
		gap: 7px;
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.pips li {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--border);
		transition:
			background-color 0.3s ease,
			width 0.3s ease;
	}
	.pips li.on {
		width: 22px;
		border-radius: 999px;
		background: var(--text-3);
	}

	.steplist {
		display: grid;
		gap: 10px;
	}
	.step {
		padding: 22px 24px;
		border-radius: var(--radius);
		border: 1px solid transparent;
		display: flex;
		flex-direction: column;
		gap: 9px;
		transition:
			border-color 0.35s ease,
			background-color 0.35s ease,
			opacity 0.35s ease;
		opacity: 0.55;
	}
	.step.on {
		opacity: 1;
		background: var(--surface);
		border-color: var(--border);
	}
	.step h3 {
		font-size: clamp(1.15rem, 2.2vw, 1.45rem);
		letter-spacing: -0.02em;
	}
	.step p {
		color: var(--text-2);
		line-height: 1.6;
		max-width: 46ch;
	}

	@media (min-width: 940px) {
		.story {
			grid-template-columns: minmax(0, 1fr) minmax(0, 0.92fr);
		}
		.stickyside {
			grid-column: 1;
			grid-row: 1;
		}
		.steplist {
			grid-column: 2;
			grid-row: 1;
			padding: 2vh 0 7vh;
			gap: 3.5vh;
		}
	}
	@media (max-width: 939px) {
		.stickyside {
			top: 70px;
			margin-inline: -16px;
			padding: 0 16px 10px;
			background: var(--bg);
			z-index: 2;
		}
		.panelbox {
			min-height: 434px;
		}
		.step {
			opacity: 1;
			padding: 14px 0;
		}
		.step.on {
			background: transparent;
			border-color: transparent;
		}
	}

	.split {
		display: grid;
		gap: clamp(30px, 5vw, 64px);
		align-items: center;
	}
	.splitcopy {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.splitart {
		display: flex;
		justify-content: center;
	}
	.ticks {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 10px;
	}
	.ticks li {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 10px;
		align-items: start;
		color: var(--text-2);
		font-size: 0.95rem;
		line-height: 1.5;
	}
	.ticks :global(svg) {
		color: var(--good);
		margin-top: 2px;
	}
	@media (min-width: 900px) {
		.split {
			grid-template-columns: minmax(0, 1.08fr) minmax(0, 0.92fr);
		}
	}

	.tier .tline {
		font-weight: 600;
		font-size: 0.9rem;
		color: var(--text);
	}
	.after {
		margin-top: 18px;
		font-size: 0.9rem;
		color: var(--text-2);
	}

	.ctacard {
		text-align: center;
		padding: clamp(32px, 6vw, 56px) clamp(20px, 5vw, 56px);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 16px;
	}
	.ctacard .lede {
		margin-inline: auto;
	}
	.ctacard .actions { justify-content: center; }
</style>
