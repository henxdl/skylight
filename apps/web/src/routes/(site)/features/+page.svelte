<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { rise } from '$lib/marketing/anim';
	import CtaBand from '$lib/marketing/CtaBand.svelte';
	import MockActivity from '$lib/marketing/MockActivity.svelte';
	import MockCourse from '$lib/marketing/MockCourse.svelte';
	import MockDashboard from '$lib/marketing/MockDashboard.svelte';
	import PageHero from '$lib/marketing/PageHero.svelte';
	import PhonePush from '$lib/marketing/PhonePush.svelte';
	import Seo from '$lib/marketing/Seo.svelte';
	import WhatIfDemo from '$lib/marketing/WhatIfDemo.svelte';
	import { COURSES } from '$lib/marketing/sample';

	// demo only, the real toggle is in the app
	let blurred = $state(true);

	const REST = [
		{ title: 'Attendance', body: 'Absences and tardies, by class and by day.' },
		{ title: 'Themes', body: 'Dark, light, high contrast and 18 others.' },
		{ title: 'Install it', body: 'Add it to your home screen and it opens like an app.' }
	];
</script>

<Seo
	title="Features · Skylight"
	description="Grades by grading period, what-if scores, a what-do-I-need solver, GPA estimates, attendance, and phone notifications when a new grade posts."
	path="/features"
/>

<PageHero
	title="What's in Skylight"
	lede="Sign in once with your Skylight account. After that it opens straight to your grades, with no ClassLink or district sign-in first."
/>

<section class="band">
	<div class="wrap">
		<h2 class="sechead" use:rise>Grades</h2>
		<div class="shots">
			<figure use:rise>
				<MockDashboard />
				<figcaption>
					Classes run in period order, with both nine weeks, exams and the semester side by side.
					Your GPA, attendance and recent changes are in the same app.
				</figcaption>
			</figure>
			<figure use:rise={{ delay: 0.08 }}>
				<MockCourse />
				<figcaption>
					Open a class to see its assignments by category, how much each category counts, and a
					chart of your grade over the term. Every class has a what-if editor and a "what do I
					need" solver.
				</figcaption>
			</figure>
		</div>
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
	<div class="wrap">
		<h2 class="sechead" use:rise>Activity and alerts</h2>
		<div class="shots">
			<figure use:rise>
				<MockActivity />
				<figcaption>
					Every grade change is listed with your average before and after, so you don't have to
					check class by class. Skylight looks for new grades every 5 minutes while it's open.
				</figcaption>
			</figure>
			<figure use:rise={{ delay: 0.08 }}>
				<div class="phone"><PhonePush /></div>
				<figcaption>
					Add Skylight to your home screen, no app store needed, and a new grade shows up like any
					other notification. With push notifications on, it checks every 15 minutes even with the
					app closed.
				</figcaption>
			</figure>
		</div>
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
				Blurs every grade in the app, so you can open Skylight around other people. Hover over or
				tap a row to see just that one.
			</p>
			<p class="small">
				Turn it on with the eye button at the top right. It only changes what's on your screen.
			</p>
		</div>
		<div class="demowrap" use:rise={{ x: 24, y: 0 }}>
			<div class="grs card">
				{#each COURSES.slice(0, 4) as c (c.name)}
					<!-- focusable so a tap or tab reveals a row, same as hover -->
					<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
					<div class="gr" class:blurred tabindex="0" role="group" aria-label="{c.name}, sample grade">
						<span>{c.name}</span>
						<b class="num">{c.nw2.toFixed(1)}</b>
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
	.small { font-size: var(--fs-base); color: var(--text-2); }
	.head { margin-bottom: 0; }
	.sechead { margin-bottom: 24px; }
	.shots { display: grid; gap: clamp(32px, 4vw, 44px); }
	figure { margin: 0; min-width: 0; }
	figcaption { margin-top: 14px; max-width: 58ch; color: var(--text-2); line-height: 1.55; }
	@media (min-width: 900px) {
		.shots { grid-template-columns: repeat(2, minmax(0, 1fr)); }
		/* subgrid rows so captions in a row start on the same line whatever the shot heights */
		figure { display: grid; grid-row: span 2; grid-template-rows: subgrid; row-gap: 0; }
	}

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
	/* hover, tap or focus reveals one row */
	.gr.blurred:hover b, .gr.blurred:focus b { filter: none; user-select: auto; }
	.gr:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; border-radius: var(--radius-sm); }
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
	.rest dd { margin: 0; color: var(--text-2); font-size: var(--fs-base); line-height: 1.5; }
	@media (min-width: 640px) {
		.rest { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	}
	@media (min-width: 940px) {
		.rest { grid-template-columns: repeat(3, minmax(0, 1fr)); }
	}
</style>
