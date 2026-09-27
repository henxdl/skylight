<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { rise } from '$lib/marketing/anim';
	import CtaBand from '$lib/marketing/CtaBand.svelte';
	import MockActivity from '$lib/marketing/MockActivity.svelte';
	import MockCourse from '$lib/marketing/MockCourse.svelte';
	import PageHero from '$lib/marketing/PageHero.svelte';
	import Seo from '$lib/marketing/Seo.svelte';

	const GRADES = [
		'Classes sorted by period.',
		'Both nine weeks, exams and the semester side by side.',
		"Assignments grouped by category, with each category's weight.",
		'A chart of your grade over the term.',
		'A what-if editor and a "what do I need" solver on every class.'
	];

	const ALERTS = [
		'A feed of every grade change, with your average before and after.',
		'Notifications on your phone, even with the app closed.',
		'Works from your home screen, no app store.',
		'Background checks every 15 minutes, if you turn them on.'
	];

	// made-up classes, only here to show what the blur looks like
	const CHIPS = [
		{ name: 'AP Calculus', pct: '91.5' },
		{ name: 'English III', pct: '88.2' },
		{ name: 'Physics', pct: '94.0' },
		{ name: 'US History', pct: '86.7' }
	];

	const REST = [
		{ title: 'Attendance', body: 'Absences and tardies, by class and by day.' },
		{ title: 'Schedule', body: 'Your classes by period, with teachers.' },
		{ title: 'Themes', body: 'Dark, light, high contrast and six others.' },
		{ title: 'Guest mode', body: 'Use it without an account. Nothing is saved.' },
		{ title: 'AI overview', body: 'An optional short summary of how your classes are going.' },
		{ title: 'Install it', body: 'Add it to your home screen and it opens like an app.' }
	];
</script>

<Seo
	title="Features · Skylight"
	description="Grades by grading period, what-if scores, a what-do-I-need solver, GPA estimates, attendance, and phone notifications when a new grade posts."
	path="/features"
/>

<PageHero title="What's in Skylight" />

<section class="band plain">
	<div class="wrap two">
		<div class="copy" use:rise>
			<h2>Grades</h2>
			<ul class="ticks">
				{#each GRADES as g (g)}
					<li><Icon name="check" size={16} /> {g}</li>
				{/each}
			</ul>
			<p class="small">
				Try the what-if calculator on the <a class="u" href="/#what-if">home page</a>.
			</p>
		</div>
		<div use:rise={{ x: 24, y: 0 }}><MockCourse /></div>
	</div>
</section>

<section class="band tint">
	<div class="wrap two">
		<div class="copy" use:rise>
			<h2>Activity and alerts</h2>
			<ul class="ticks">
				{#each ALERTS as g (g)}
					<li><Icon name="check" size={16} /> {g}</li>
				{/each}
			</ul>
		</div>
		<div use:rise={{ x: 24, y: 0 }}><MockActivity /></div>
	</div>
</section>

<section class="band">
	<div class="wrap narrow">
		<div class="head" use:rise>
			<h2>GPA and history</h2>
			<p class="lede">
				Ranked, cumulative and unweighted GPA, plus the courses and marks behind them.
			</p>
		</div>
	</div>
</section>

<section class="band tint" id="incognito">
	<div class="wrap two">
		<div class="copy" use:rise>
			<h2>Incognito mode</h2>
			<p class="lede">
				Blurs every grade in the app, so you can open Skylight around other people. Hover over a
				row to see just that one.
			</p>
			<p class="small">
				Turn it on with the eye button at the top right. It only changes what's on your screen, and
				the setting stays in your browser.
			</p>
		</div>
		<div class="grs card" aria-hidden="true" use:rise={{ x: 24, y: 0 }}>
			{#each CHIPS as c, i (c.name)}
				<div class="gr" class:shown={i === 1}>
					<span>{c.name}</span>
					<b class="num">{c.pct}</b>
				</div>
			{/each}
		</div>
	</div>
</section>

<section class="band">
	<div class="wrap">
		<h2 class="resthead" use:rise>Everything else</h2>
		<dl class="rest" use:rise={{ children: true, y: 16 }}>
			{#each REST as r (r.title)}
				<div>
					<dt>{r.title}</dt>
					<dd>{r.body}</dd>
				</div>
			{/each}
		</dl>
	</div>
</section>

<CtaBand />

<style>
	.two {
		display: grid;
		gap: clamp(24px, 4vw, 44px);
		align-items: center;
	}
	@media (min-width: 900px) {
		.two {
			grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.05fr);
		}
	}
	.copy {
		display: flex;
		flex-direction: column;
		gap: 18px;
	}
	.small { font-size: 0.92rem; color: var(--text-2); }
	.ticks {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 12px;
	}
	.ticks li {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 11px;
		align-items: start;
		color: var(--text-2);
		line-height: 1.55;
	}
	.ticks :global(svg) {
		color: var(--good);
		margin-top: 3px;
	}
	.head { margin-bottom: 0; }

	.grs { display: grid; gap: 4px; padding: 10px 22px; }
	.gr {
		display: flex;
		justify-content: space-between;
		gap: 16px;
		padding: 14px 0;
	}
	.gr + .gr { border-top: 1px solid var(--border); }
	.gr span { color: var(--text-2); }
	.gr b {
		font-weight: 600;
		filter: blur(7px);
		user-select: none;
		transition: filter 0.2s ease;
	}
	/* one row revealed, same as hovering a row in the app */
	.gr.shown b, .gr:hover b { filter: none; }

	.resthead { margin-bottom: 24px; }
	.rest {
		margin: 0;
		display: grid;
		gap: 22px 32px;
	}
	.rest dt { font-weight: 600; margin-bottom: 4px; }
	.rest dd { margin: 0; color: var(--text-2); font-size: 0.95rem; line-height: 1.5; }
	@media (min-width: 640px) {
		.rest { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	}
	@media (min-width: 940px) {
		.rest { grid-template-columns: repeat(3, minmax(0, 1fr)); }
	}
</style>
