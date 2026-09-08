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

	const LEVELS = [
		{ name: 'Guest', body: "Nothing is saved. Close the tab and it's gone." },
		{
			name: 'Account',
			body: 'Your Skyward login and grades are encrypted with your Skylight password.'
		},
		{
			name: 'Background alerts',
			body: "Optional. Lets Skylight check while you're away, at some cost to privacy."
		}
	];
</script>

<Seo
	title="Skylight: a better window for Skyward"
	description="Skylight shows your Plano ISD Skyward grades on one screen, with a what-if calculator for every class and a notification when a new grade posts."
	path="/"
/>

<section class="hero">
	<div class="lines" aria-hidden="true"></div>
	<div class="beam" aria-hidden="true"></div>

	<div class="wrap herogrid">
		<div class="copy">
			<h1>
				{#each HEAD as w, i (w)}<span class="w" style:--i={i}>{w}</span>{' '}{/each}
			</h1>
			<p class="lede">
				Every class on one screen, a what-if calculator for each one, and a notification when a new
				grade posts. Sign in with your Plano ISD Skyward login.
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
	<div class="wrap split">
		<div class="splitcopy" use:rise>
			<h2>Know when a grade posts</h2>
			<p class="lede">
				Skylight checks Skyward for you and tells you what changed: the class, the assignment, and
				how your average moved.
			</p>
			<p class="small">
				Add it to your home screen for notifications on your phone. Off until you turn it on.
			</p>
		</div>
		<div class="splitart" use:rise={{ x: 24, y: 0 }}><PhonePush /></div>
	</div>
</section>

<section class="band tint" id="what-if">
	<div class="wrap">
		<div class="head" use:rise>
			<h2>What do you need on the next test?</h2>
			<p class="lede">
				Change a score, add one that hasn't happened yet, and watch the grade move. Try it on a
				sample class.
			</p>
		</div>
		<div use:rise={{ y: 24 }}><WhatIfDemo /></div>
	</div>
</section>

<section class="band">
	<div class="wrap split flip">
		<div class="splitcopy" use:rise>
			<h2>All your classes, in order</h2>
			<p class="lede">
				Sorted by period, with both nine weeks and the semester side by side. GPA, attendance and
				your schedule are in there too.
			</p>
			<div class="actions">
				<a class="btn" href="/features">See everything it does <Icon name="arrow" size={16} /></a>
			</div>
		</div>
		<div class="splitart" use:rise={{ x: -24, y: 0 }}><MockDashboard /></div>
	</div>
</section>

<section class="band tint">
	<div class="wrap levels">
		<div class="levelcopy" use:rise>
			<h2>You choose what's stored</h2>
			<p class="lede">Start as a guest and nothing is saved. Make an account when you want more.</p>
			<a class="u" href="/security">How your login is protected</a>
		</div>
		<dl class="card levellist" use:rise={{ y: 20 }}>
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
	<div class="wrap" use:rise={{ y: 24 }}>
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
		padding: clamp(36px, 6vw, 72px) 0 clamp(52px, 7vw, 84px);
	}
	/* a soft shaft of light onto the card, gray so it works on every theme */
	.beam {
		position: absolute;
		inset: -20% -10% auto 25%;
		height: 130%;
		z-index: 0;
		pointer-events: none;
		background: linear-gradient(
			200deg,
			color-mix(in srgb, var(--text) 8%, transparent),
			transparent 62%
		);
		mask-image: radial-gradient(70% 70% at 70% 30%, #000, transparent);
		transform-origin: top right;
		animation: beam 0.9s ease-out both;
	}
	@keyframes beam {
		from {
			opacity: 0;
			transform: scaleY(0.6);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}
	.lines {
		position: absolute;
		inset: 0;
		z-index: 0;
		pointer-events: none;
		background-image:
			linear-gradient(var(--border) 1px, transparent 1px),
			linear-gradient(90deg, var(--border) 1px, transparent 1px);
		background-size: 56px 56px;
		opacity: 0.45;
		mask-image: radial-gradient(60% 70% at 70% 35%, #000, transparent);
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
	/* css, not gsap, so the headline paints before the motion chunk loads */
	.w {
		display: inline-block;
		animation: rise 0.7s calc(var(--i) * 60ms) cubic-bezier(0.2, 0.7, 0.2, 1) both;
	}
	.copy > :not(h1) { animation: rise 0.7s 0.3s cubic-bezier(0.2, 0.7, 0.2, 1) both; }
	.copy > .actions { animation-delay: 0.4s; }
	.under { font-size: 0.88rem; color: var(--text-2); }
	.stagewrap { min-width: 0; }

	@media (min-width: 1000px) {
		.herogrid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
		.hero { padding-top: 60px; }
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

	.ctacard {
		text-align: center;
		padding: clamp(32px, 6vw, 56px) clamp(20px, 5vw, 56px);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 16px;
	}
	.ctacard .actions { justify-content: center; }
</style>
