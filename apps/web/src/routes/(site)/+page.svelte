<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { magnetic, rise } from '$lib/marketing/anim';
	import HeroStage from '$lib/marketing/HeroStage.svelte';
	import MockDashboard from '$lib/marketing/MockDashboard.svelte';
	import PhonePush from '$lib/marketing/PhonePush.svelte';
	import Seo from '$lib/marketing/Seo.svelte';
	import WhatIfDemo from '$lib/marketing/WhatIfDemo.svelte';
	import { page } from '$app/state';
	import { appHref } from '$lib/site';

	const appLink = (path: string) => appHref(page.url.host, path);

	const HEAD = ['A', 'better', 'window', 'for', 'Skyward.'];

	const WAYS = [
		{
			name: 'In Skyward',
			steps: [
				'Sign in to ClassLink.',
				'Sign in through the district.',
				'Sign in to Skyward.',
				'Open each screen to find the number you wanted.'
			]
		},
		{
			name: 'In Skylight',
			steps: [
				'Open the page.',
				'Your grades, GPA and recent changes are on one screen.'
			]
		}
	];

	const LEVELS = [
		{ name: 'Guest', body: 'Nothing is saved on the server. Your grades stay on your device.' },
		{
			name: 'Account',
			body: 'Your Skyward login and grades are encrypted with your Skylight password.'
		},
		{
			name: 'Background alerts',
			body: "Turned on when you enable push. Lets Skylight check while you're away, at some cost to privacy."
		}
	];
</script>

<Seo
	title="Skylight: a better window for Skyward"
	description="Skylight shows your Plano ISD Skyward grades on one screen, with a what-if calculator for every class and a notification when a new grade posts."
	path="/"
/>

<section class="hero">
	<div class="floor" aria-hidden="true"></div>
	<div class="beam" aria-hidden="true"></div>
	<div class="beam two" aria-hidden="true"></div>

	<div class="wrap herogrid">
		<div class="copy">
			<h1>
				{#each HEAD as w, i (w)}<span class="w" class:hl={i === HEAD.length - 1} style:--i={i}>{w}</span>{' '}{/each}
			</h1>
			<p class="lede">
				Skylight shows every class on one screen, with a what-if calculator for each one and a
				notification when a new grade posts. Sign in with your Plano ISD Skyward login.
			</p>

			<div class="actions">
				<a class="btn primary lg" href={appLink('/app/login')} use:magnetic={{ strength: 0.2 }}>
					Open Skylight <Icon name="arrow" size={18} />
				</a>
				<a class="btn lg ghost" href={appLink('/app/guest')}>Try as guest</a>
			</div>

			<p class="under">Free. Plano ISD Skyward accounts only.</p>
		</div>

		<div class="stagewrap"><HeroStage /></div>
	</div>
</section>

<section class="band">
	<div class="wrap ways">
		<div class="levelcopy" use:rise={{ y: 40, blur: 8 }}>
			<h2>Open it and it's there</h2>
			<p class="lede">
				Sign in once with your Skylight account, and after that it opens straight to your grades.
			</p>
			<p class="small">Guest mode asks for your Skyward login each visit.</p>
		</div>
		<div class="waylist" use:rise={{ y: 30, children: true, stagger: 0.12 }}>
			{#each WAYS as w (w.name)}
				<div class="card way">
					<h3>{w.name}</h3>
					<ol>
						{#each w.steps as s (s)}<li>{s}</li>{/each}
					</ol>
				</div>
			{/each}
		</div>
	</div>
</section>

<section class="band">
	<div class="wrap split">
		<div class="splitcopy" use:rise={{ y: 40, blur: 8 }}>
			<h2>Know when a grade posts</h2>
			<p class="lede">
				Skylight checks Skyward for you and tells you what changed: the class, the assignment, and
				how your average moved.
			</p>
			<p class="small">
				Add it to your home screen for notifications on your phone. Off until you turn it on.
			</p>
		</div>
		<div class="splitart"><PhonePush /></div>
	</div>
</section>

<section class="band tint" id="what-if">
	<div class="wrap">
		<div class="head" use:rise={{ y: 40, blur: 8 }}>
			<h2>What do you need on the next test?</h2>
			<p class="lede">
				Change a score, add one that hasn't happened yet, and watch the grade move. Try it on a
				sample class.
			</p>
		</div>
		<div use:rise={{ y: 60, scale: 0.96 }}><WhatIfDemo /></div>
	</div>
</section>

<section class="band">
	<div class="wrap split flip">
		<div class="splitcopy" use:rise={{ y: 40, blur: 8 }}>
			<h2>All your classes, in order</h2>
			<p class="lede">
				Sorted by period, with both nine weeks and the semester side by side. GPA, attendance and
				your schedule are in there too.
			</p>
			<p class="small">
				Opening it around other people? <a class="u" href="/features#incognito">Incognito mode</a> blurs every grade.
			</p>
			<div class="actions">
				<a class="btn" href="/features">See everything it does <Icon name="arrow" size={16} /></a>
			</div>
		</div>
		<div class="splitart" use:rise={{ x: -60, y: 0, scale: 0.94 }}><MockDashboard /></div>
	</div>
</section>

<section class="band tint">
	<div class="wrap levels">
		<div class="levelcopy" use:rise={{ y: 40, blur: 8 }}>
			<h2>You choose what's stored</h2>
			<p class="lede">Start as a guest and nothing is saved. Make an account when you want more.</p>
			<a class="u" href="/security">How your login is protected</a>
		</div>
		<dl class="card levellist" use:rise={{ y: 30, children: true, stagger: 0.12 }}>
			{#each LEVELS as l (l.name)}
				<div class="lvl">
					<dt>{l.name}</dt>
					<dd>{l.body}</dd>
				</div>
			{/each}
		</dl>
	</div>
</section>

<section class="band cta">
	<div class="floor low" aria-hidden="true"></div>
	<div class="wrap" use:rise={{ y: 60, scale: 0.94, blur: 10 }}>
		<div class="ctacard card">
			<h2>See your own grades</h2>
			<div class="actions">
				<a class="btn primary lg" href={appLink('/app/login')} use:magnetic={{ strength: 0.2 }}>
					Open Skylight <Icon name="arrow" size={18} />
				</a>
				<a class="btn lg ghost" href={appLink('/app/guest')}>Try as guest</a>
			</div>
			<p class="small">Free and open source. Not made by Skyward or Plano ISD.</p>
		</div>
	</div>
</section>

<style>
	.hero {
		position: relative;
		overflow: clip;
		background: var(--m-hero, none);
		padding: clamp(40px, 7vw, 96px) 0 clamp(72px, 10vw, 140px);
	}
	/* two shafts of light from above onto the card, gray so they work on every theme */
	.beam {
		position: absolute;
		top: -30%;
		left: 40%;
		width: 64%;
		height: 150%;
		z-index: 0;
		pointer-events: none;
		background: conic-gradient(
			at 50% 0%,
			transparent 150deg,
			var(--m-beam, color-mix(in srgb, var(--text) 16%, transparent)) 180deg,
			transparent 210deg
		);
		mask-image: linear-gradient(#000 20%, transparent 85%);
		transform-origin: 50% 0;
		animation:
			beam 1.6s cubic-bezier(0.16, 1, 0.3, 1) both,
			sway 9s 1.6s ease-in-out infinite alternate;
	}
	.beam.two {
		left: 10%;
		width: 50%;
		opacity: 0.55;
		animation:
			beam 1.8s 0.2s cubic-bezier(0.16, 1, 0.3, 1) both,
			sway 11s 2s ease-in-out infinite alternate-reverse;
	}
	@keyframes beam {
		from {
			opacity: 0;
			transform: scaleY(0.3) rotate(-8deg);
		}
	}
	@keyframes sway {
		from { transform: rotate(-4deg); }
		to { transform: rotate(4deg); }
	}
	/* a grid floor running toward you under the hero, fades out before the horizon */
	.floor {
		position: absolute;
		left: -50%;
		right: -50%;
		bottom: 0;
		height: 90%;
		z-index: 0;
		pointer-events: none;
		background-image:
			linear-gradient(var(--border) 1px, transparent 1px),
			linear-gradient(90deg, var(--border) 1px, transparent 1px);
		background-size: 64px 64px;
		transform: perspective(600px) rotateX(58deg);
		transform-origin: 50% 100%;
		mask-image: linear-gradient(transparent 10%, #000 60%, #000 80%, transparent);
		animation:
			fade 1.4s 0.4s ease both,
			roll 2.6s linear infinite;
	}
	@keyframes roll {
		to { background-position: 0 64px; }
	}

	.herogrid {
		position: relative;
		z-index: 1;
		display: grid;
		gap: clamp(56px, 7vw, 72px);
		align-items: center;
	}
	.copy {
		display: flex;
		flex-direction: column;
		gap: 22px;
		max-width: 44rem;
	}
	.copy h1 {
		margin: 0;
		max-width: 11ch;
		font-size: clamp(2.7rem, 8vw, 4.9rem);
		line-height: 0.98;
		letter-spacing: -0.045em;
	}
	/* css, not gsap, so the headline paints before the motion chunk loads */
	.w {
		display: inline-block;
		animation: word 1s calc(0.1s + var(--i) * 90ms) cubic-bezier(0.16, 1, 0.3, 1) both;
	}
	@keyframes word {
		from {
			opacity: 0;
			filter: blur(12px);
			transform: translateY(0.45em) rotate(3deg);
		}
	}
	/* a light sweeps across the last word once it lands */
	/* background-clip only paints inside the box, the padding keeps the y's descender lit */
	.w.hl {
		padding: 0 0.06em 0.14em 0;
		margin-bottom: -0.14em;
		background: linear-gradient(
			100deg,
			var(--text) 35%,
			var(--text-3) 50%,
			var(--text) 65%
		);
		background-size: 300% 100%;
		background-position: 100% 0;
		background-clip: text;
		color: transparent;
		animation:
			word 1s calc(0.1s + var(--i) * 90ms) cubic-bezier(0.16, 1, 0.3, 1) both,
			sheen 1.8s 1.1s ease-in-out both;
	}
	@keyframes sheen {
		from { background-position: 100% 0; }
		to { background-position: 0 0; }
	}
	.copy > :not(h1) { animation: rise 0.8s 0.55s cubic-bezier(0.2, 0.7, 0.2, 1) both; }
	.copy > .actions { animation-delay: 0.68s; }
	.copy > .under { animation-delay: 0.8s; }
	.under { font-size: 0.88rem; color: var(--text-2); }
	.stagewrap { min-width: 0; }

	@media (min-width: 1000px) {
		/* top-aligned so the card growing as rows land doesn't drag the headline around */
		.herogrid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: start; }
		.copy { padding-top: 64px; }
		.hero { padding-top: 84px; }
	}

	/* hairlines that fade out at the ends instead of the hard full-width border */
	section.band {
		position: relative;
		border-top: 0;
		padding: clamp(64px, 9vw, 112px) 0;
	}
	section.band::before {
		content: '';
		position: absolute;
		top: 0;
		left: 10%;
		right: 10%;
		height: 1px;
		background: linear-gradient(90deg, transparent, var(--border), transparent);
	}
	section.band h2 {
		font-size: clamp(1.9rem, 4.8vw, 3.1rem);
		line-height: 1.04;
		letter-spacing: -0.035em;
	}
	/* a pool of light under each piece of art */
	.splitart {
		position: relative;
		isolation: isolate;
	}
	.splitart::before {
		content: '';
		position: absolute;
		inset: -12% -8%;
		z-index: -1;
		background: radial-gradient(closest-side, var(--m-pool, color-mix(in srgb, var(--text) 9%, transparent)), transparent);
		filter: blur(20px);
	}
	#what-if {
		background:
			radial-gradient(60% 50% at 50% 0%, var(--m-band-top, color-mix(in srgb, var(--text) 7%, transparent)), transparent),
			color-mix(in srgb, var(--surface) 55%, transparent);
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
		min-width: 0;
	}
	/* the phone sizes itself, the dashboard mock needs a width to fill */
	.flip .splitart > :global(*) { width: 100%; max-width: 520px; }
	.small {
		font-size: 0.9rem;
		color: var(--text-3);
		max-width: 52ch;
	}
	@media (min-width: 900px) {
		.split { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
		/* mock on the left so the page doesn't read as one long column of right-hand art */
		.split.flip .splitart { grid-row: 1; }
	}

	.ways {
		display: grid;
		gap: clamp(24px, 4vw, 48px);
		align-items: center;
	}
	.waylist { display: grid; gap: 16px; }
	.way { padding: 20px 22px; }
	.way h3 { font-size: 1rem; margin-bottom: 8px; }
	.way ol {
		margin: 0;
		padding-left: 1.2em;
		display: grid;
		gap: 6px;
		color: var(--text-2);
		line-height: 1.5;
	}
	@media (min-width: 900px) {
		.ways { grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr); }
	}

	.levels {
		display: grid;
		gap: clamp(24px, 4vw, 48px);
		align-items: center;
	}
	.levelcopy {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 14px;
	}
	.levelcopy .u { font-size: 0.95rem; }
	.levellist { margin: 0; padding: 6px 22px; }
	.lvl {
		display: grid;
		gap: 4px;
		padding: 16px 0;
	}
	.lvl + .lvl { border-top: 1px solid var(--border); }
	.lvl dt { font-weight: 600; }
	.lvl dd {
		margin: 0;
		color: var(--text-2);
		font-size: 0.95rem;
		line-height: 1.5;
	}
	@media (min-width: 900px) {
		.levels { grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr); }
		.lvl { grid-template-columns: 11rem 1fr; gap: 16px; }
	}

	.cta {
		overflow: clip;
		padding-bottom: clamp(90px, 13vw, 170px);
	}
	.floor.low { height: 55%; }
	.cta .wrap {
		position: relative;
		z-index: 1;
	}
	.ctacard {
		position: relative;
		text-align: center;
		padding: clamp(44px, 8vw, 88px) clamp(20px, 5vw, 56px);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 20px;
		background:
			radial-gradient(70% 90% at 50% 0%, var(--m-card-top, color-mix(in srgb, var(--text) 9%, transparent)), transparent),
			var(--surface);
		box-shadow:
			var(--m-lift-3, 0 50px 120px rgb(0 0 0 / 0.35)),
			0 0 0 1px color-mix(in srgb, var(--text) 6%, transparent);
	}
	/* a bright edge that runs around the card, masked down to just the border */
	.ctacard::before {
		content: '';
		position: absolute;
		inset: -1px;
		border-radius: inherit;
		padding: 1px;
		background: conic-gradient(
			from var(--edge),
			transparent 0 70%,
			color-mix(in srgb, var(--text) 70%, transparent) 85%,
			transparent 100%
		);
		mask:
			linear-gradient(#000 0 0) content-box,
			linear-gradient(#000 0 0);
		mask-composite: exclude;
		animation: edge 6s linear infinite;
		pointer-events: none;
	}
	@property --edge {
		syntax: '<angle>';
		inherits: false;
		initial-value: 0deg;
	}
	@keyframes edge {
		to { --edge: 360deg; }
	}
	section.cta h2 { font-size: clamp(2.3rem, 6.4vw, 4.2rem); }
	.ctacard .actions { justify-content: center; }
</style>
