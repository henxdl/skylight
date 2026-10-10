<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { rise } from '$lib/marketing/anim';
	import CtaBand from '$lib/marketing/CtaBand.svelte';
	import MockActivity from '$lib/marketing/MockActivity.svelte';
	import MockCourse from '$lib/marketing/MockCourse.svelte';
	import PageHero from '$lib/marketing/PageHero.svelte';
	import PhonePush from '$lib/marketing/PhonePush.svelte';
	import Seo from '$lib/marketing/Seo.svelte';
	import WhatIfDemo from '$lib/marketing/WhatIfDemo.svelte';

	// demo only, the real toggle is in the app
	let blurred = $state(true);

	const EASY = [
		'Open the page and your grades are already there, no ClassLink or district sign-in first.',
		'Grades, GPA, attendance, your schedule and recent changes all live in the same app.',
		'The activity feed shows what changed, so you do not have to check class by class.'
	];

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
		'Checks every 5 minutes while the app is open, and every 15 minutes in the background with background alerts on.'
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
		{ title: 'Guest mode', body: 'Use it without an account. Nothing is saved on my server.' },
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
	<div class="wrap narrow">
		<div class="copy" use:rise>
			<h2>Open it and it's there</h2>
			<ul class="ticks">
				{#each EASY as g (g)}
					<li><Icon name="check" size={16} /> {g}</li>
				{/each}
			</ul>
			<p class="small">You sign in once with your Skylight account. Guest mode asks for your Skyward login each visit.</p>
		</div>
	</div>
</section>

<section class="band">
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

<section class="band tint" id="what-if">
	<div class="wrap">
		<div class="head" use:rise>
			<h2>What do you need on the next test?</h2>
			<p class="lede">Change a score or add one that hasn't happened yet, and watch the grade move.</p>
		</div>
		<div class="demo" use:rise={{ y: 40, scale: 0.97 }}><WhatIfDemo /></div>
	</div>
</section>

<section class="band">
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

<section class="band tint">
	<div class="wrap two">
		<div class="copy" use:rise>
			<h2>Notifications on your phone</h2>
			<p class="lede">Add Skylight to your home screen and a new grade shows up like any other notification.</p>
		</div>
		<div class="phone" use:rise={{ x: 24, y: 0 }}><PhonePush /></div>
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

<section class="band" id="incognito">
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
		<div class="demowrap" use:rise={{ x: 24, y: 0 }}>
			<div class="grs card">
				{#each CHIPS as c (c.name)}
					<!-- focusable so keyboard users can reveal a row, same as hover -->
					<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
					<div class="gr" class:blurred tabindex="0" role="group" aria-label="{c.name}, hover or focus to reveal">
						<span>{c.name}</span>
						<b class="num">{c.pct}</b>
					</div>
				{/each}
			</div>
			<button type="button" class="btn" aria-pressed={blurred} onclick={() => (blurred = !blurred)}>
				<Icon name={blurred ? 'eyeoff' : 'eye'} size={16} />
				{blurred ? 'Incognito on' : 'Incognito off'}
			</button>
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
		transition: filter 0.2s ease;
	}
	.gr.blurred b { filter: blur(7px); user-select: none; }
	/* hover or focus reveals one row, same as in the app */
	.gr.blurred:hover b, .gr.blurred:focus-visible b { filter: none; user-select: auto; }
	.gr:focus-visible { outline: 2px solid var(--text-2); outline-offset: 2px; border-radius: 6px; }
	.demowrap { display: grid; gap: 14px; justify-items: start; }
	.demowrap .grs { width: 100%; }
	.phone { display: flex; justify-content: center; min-width: 0; }
	.demo { margin-top: 24px; }

	.resthead { margin-bottom: 24px; }
	.rest {
		margin: 0;
		display: grid;
		gap: 22px 32px;
	}
	.rest > div {
		padding: 14px 16px;
		border: 1px solid transparent;
		border-radius: var(--radius);
		transition: border-color 0.2s ease, background 0.2s ease;
	}
	.rest > div:hover { border-color: var(--border); background: var(--surface); }
	.rest dt { font-weight: 600; margin-bottom: 4px; }
	.rest dd { margin: 0; color: var(--text-2); font-size: 0.95rem; line-height: 1.5; }
	@media (min-width: 640px) {
		.rest { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	}
	@media (min-width: 940px) {
		.rest { grid-template-columns: repeat(3, minmax(0, 1fr)); }
	}
</style>
