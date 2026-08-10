<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { rise } from '$lib/marketing/anim';
	import CtaBand from '$lib/marketing/CtaBand.svelte';
	import { REPO_URL } from '$lib/marketing/nav';
	import PageHero from '$lib/marketing/PageHero.svelte';
	import Seo from '$lib/marketing/Seo.svelte';

	const STACK = [
		{
			icon: 'gpa' as const,
			title: 'A portable core',
			body: "The whole Skyward integration and all the grade math sit in one TypeScript package that uses nothing but fetch and WebCrypto. Moving it off Cloudflare would be a weekend's work, not a rewrite."
		},
		{
			icon: 'home' as const,
			title: 'SvelteKit front end',
			body: "The dashboard and this site are the same SvelteKit app. No component library, no icon package, no web fonts. It's all hand-written, which is why it loads quickly."
		},
		{
			icon: 'refresh' as const,
			title: 'Cloudflare',
			body: 'Hosting, the database, rate limiting, the background job and the optional AI overview. None of the app logic is tied to any of it.'
		},
		{
			icon: 'settings' as const,
			title: 'Open source',
			body: 'PolyForm Noncommercial 1.0.0, so you can read what it actually does with a Skyward login instead of taking this page at its word.'
		}
	];
</script>

<Seo
	title="About · Skylight"
	description="Skylight is a free, open-source grade app for students with a Plano ISD Skyward login. What it is, why it was built, what it runs on, and what it is not."
	path="/about"
/>

<PageHero
	eyebrow="About"
	title="Why Skylight exists"
	lede="Skyward can tell you your grade. It just takes three screens to say it, and it never tells you when it changes."
/>

<section class="band">
	<div class="wrap narrow">
		<div class="prose" use:rise={{ y: 18 }}>
			<h2>The problem</h2>
			<p>
				Skyward knows every assignment, every weight and every mark. Ask it something simple, like
				what your grade is right now or what you need on the next test, and you end up doing the
				work yourself across three screens. Skylight answers both on one screen, and tells you when
				the answer moves.
			</p>

			<h2>What it is</h2>
			<p>
				A free, open-source web app for students with a Plano ISD Skyward (Qmlativ) login. It signs
				in to Skyward for you, works your grades out from the assignments behind them, and adds a
				what-if calculator, GPA estimates, attendance, your schedule and alerts when something
				changes. How much of that gets stored is your call, and guest mode stores none of it.
			</p>

			<h2>What it isn't</h2>
			<p>
				It isn't a school product. <strong
					>Skylight is not affiliated with, endorsed by, or supported by Skyward, Inc., Qmlativ, or
					Plano ISD.</strong
				> It isn't an official record either: the grades, GPA and rank here are calculated, so check Skyward
				for anything that counts. And it can break. It reads Skyward's website, so a change there can
				stop it working until someone updates it.
			</p>
		</div>
	</div>
</section>

<section class="band tint">
	<div class="wrap">
		<div class="head" use:rise>
			<span class="eyebrow">Stack</span>
			<h2>What it runs on</h2>
		</div>
		<div class="tiles two" use:rise={{ children: true, y: 22 }}>
			{#each STACK as s (s.title)}
				<div class="card tile lift">
					<span class="ico"><Icon name={s.icon} size={19} /></span>
					<h3>{s.title}</h3>
					<p>{s.body}</p>
				</div>
			{/each}
		</div>
		<p class="foot">
			The source is on <a class="u" href={REPO_URL} target="_blank" rel="noopener noreferrer"
				>GitHub</a
			>, so you can check every claim on this page against the code.
		</p>
	</div>
</section>

<section class="band">
	<div class="wrap narrow">
		<div class="head" use:rise>
			<span class="eyebrow">Principles</span>
			<h2>Rules it sticks to</h2>
		</div>
		<ol class="steps" use:rise={{ children: true, y: 20, stagger: 0.08 }}>
			<li class="card">
				<div>
					<h3>Keep as little as possible.</h3>
					<p>
						Guest mode saves nothing. Anything an account keeps has to earn its place, and the one
						setting that gives something up says so before you pick it.
					</p>
				</div>
			</li>
			<li class="card">
				<div>
					<h3>Do the math where the data already is.</h3>
					<p>
						The what-if calculator and the solver run in your browser. No server needs to see a
						grade you are only imagining.
					</p>
				</div>
			</li>
			<li class="card">
				<div>
					<h3>Put the bad parts on the page too.</h3>
					<p>
						It's unofficial, it depends on Skyward not changing, the GPA figures are estimates, and
						background alerts are genuinely weaker than leaving them off. All of that is written
						down here on purpose.
					</p>
				</div>
			</li>
		</ol>
	</div>
</section>

<CtaBand />

<style>
	.foot {
		margin-top: 18px;
		font-size: 0.9rem;
		color: var(--text-2);
	}
</style>
