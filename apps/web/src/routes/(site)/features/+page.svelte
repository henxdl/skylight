<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { rise } from '$lib/marketing/anim';
	import CtaBand from '$lib/marketing/CtaBand.svelte';
	import MockCourse from '$lib/marketing/MockCourse.svelte';
	import PageHero from '$lib/marketing/PageHero.svelte';
	import PhonePush from '$lib/marketing/PhonePush.svelte';
	import Seo from '$lib/marketing/Seo.svelte';
	import WhatIfDemo from '$lib/marketing/WhatIfDemo.svelte';

	const GRADEBOOK = [
		'Live grades for every class.',
		'Terms, exams and semester grades.',
		'Assignments grouped by category.'
	];

	const GPA = [
		'Ranked, cumulative and unweighted GPA.',
		'Academic history: the courses and marks behind those numbers.',
		'The figures come from configured rules - they are estimates, not an official transcript or an official rank.'
	];

	const EXTRA = [
		{
			icon: 'calendar' as const,
			title: 'Attendance & schedule',
			body: 'Keep track of attendance and your schedule.'
		},
		{
			icon: 'refresh' as const,
			title: 'Guest mode',
			body: 'Try Skylight without an account.'
		}
	];
</script>

<Seo
	title="Features · Skylight"
	description="Everything Skylight does: a live gradebook worked out from your own assignments, a what-if calculator and solver that run in your browser, GPA estimates, academic history, attendance, schedule and push notifications."
	path="/features"
/>

<PageHero
	eyebrow="Features"
	title="Everything Skylight does"
	lede="Skylight is packed with powerful features designed to help you get the most out of your grades."
/>

<section class="band">
	<div class="wrap">
		<div class="head" use:rise>
			<span class="eyebrow">The gradebook</span>
			<h2>Grades worked out, not copied across</h2>
			<p class="lede">
				Skylight doesn't reprint the number Skyward shows. It reads your assignments and their
				category weights and works the grade out itself, which is the only reason what-if can
				work.
			</p>
		</div>

		<div class="two" use:rise={{ y: 24 }}>
			<ul class="ticks">
				{#each GRADEBOOK as g (g)}
					<li><Icon name="check" size={16} /> {g}</li>
				{/each}
			</ul>
			<MockCourse />
		</div>
	</div>
</section>

<section class="band tint">
	<div class="wrap">
		<div class="head" use:rise>
			<span class="eyebrow">What-if</span>
			<h2>Two questions, both answered here</h2>
			<p class="lede">
				What happens to my grade if I get this, and what do I need on the next one. Both are
				arithmetic on data your browser already has, so neither one goes to a server.
			</p>
		</div>
		<div use:rise={{ y: 24 }}><WhatIfDemo /></div>
	</div>
</section>

<section class="band">
	<div class="wrap">
		<div class="head" use:rise>
			<span class="eyebrow">GPA</span>
			<h2>GPA and academic history</h2>
		</div>
		<div class="two" use:rise={{ y: 22 }}>
			<ul class="ticks">
				{#each GPA as g (g)}
					<li><Icon name="check" size={16} /> {g}</li>
				{/each}
			</ul>
			<div class="note">
				<span class="mark"><Icon name="gpa" size={18} /></span>
				<p>
					GPA rules change by district, by year and by course. Skylight works yours out from
					the rules it has been given, which is close enough to plan around. Anything official
					comes from your counsellor.
				</p>
			</div>
		</div>
	</div>
</section>

<section class="band tint">
	<div class="wrap split">
		<div class="splitcopy" use:rise>
			<span class="eyebrow">Notifications</span>
			<h2>New grades, as one readable line</h2>
			<p class="lede">
				Skylight compares what it just loaded against what it saw last time and writes the
				difference down: the class, what posted, and what it did to that class's grade.
				<strong>AP Calculus BC · 100 on Unit 2 Exam · 90.3 → 91.5 (+1.2)</strong>.
			</p>
			<ul class="ticks">
				<li><Icon name="check" size={16} /> An activity feed of every change it has caught</li>
				<li><Icon name="check" size={16} /> Desktop notifications while a tab is open</li>
				<li><Icon name="check" size={16} /> Web Push to your phone with the app closed</li>
				<li><Icon name="check" size={16} /> Installs to your home screen, with no app store involved</li>
				<li><Icon name="check" size={16} /> Background checks every 15 minutes, if you turn them on</li>
			</ul>
		</div>
		<div class="splitart" use:rise={{ x: 24, y: 0 }}><PhonePush /></div>
	</div>
</section>

<section class="band">
	<div class="wrap">
		<div class="head" use:rise>
			<span class="eyebrow">The rest</span>
			<h2>Smaller things</h2>
		</div>
		<div class="tiles two" use:rise={{ children: true, y: 22 }}>
			{#each EXTRA as t (t.title)}
				<div class="card tile lift">
					<span class="ico"><Icon name={t.icon} size={19} /></span>
					<h3>{t.title}</h3>
					<p>{t.body}</p>
				</div>
			{/each}
		</div>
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

	.split {
		display: grid;
		gap: clamp(28px, 5vw, 60px);
		align-items: center;
	}
	.splitcopy {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.splitcopy strong {
		color: var(--text);
		font-weight: 600;
	}
	.splitart {
		display: flex;
		justify-content: center;
	}
	@media (min-width: 900px) {
		.split {
			grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr);
		}
	}
</style>
