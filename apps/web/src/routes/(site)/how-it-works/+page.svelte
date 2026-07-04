<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { rise } from '$lib/marketing/anim';
	import CtaBand from '$lib/marketing/CtaBand.svelte';
	import MockActivity from '$lib/marketing/MockActivity.svelte';
	import PageHero from '$lib/marketing/PageHero.svelte';
	import Seo from '$lib/marketing/Seo.svelte';

	const STEPS = [
		{
			title: 'You give Skylight your Skyward login',
			body: 'The same username and password you use for Plano ISD Skyward - Skylight uses it for one thing: signing in to Skyward as you.'
		},
		{
			title: 'It signs in and reads your pages',
			body: 'It follows the district sign-in chain, then reading the screens like grades, assignments, attendance, schedule, academic history is what you would have done. No extension and no automated browser. It talks to Skyward directly.'
		},
		{
			title: 'It works the grades out again',
			body: 'Assignments get grouped into their categories and weighted the way your course weights them. That is why a grade moves when you change an assignment, and it is what makes what-if work at all.'
		},
		{
			title: 'You pick what gets kept',
			body: 'Guest mode keeps everything in the tab and saves nothing. An account keeps your Skyward login and grades encrypted. On top of that you can let a background job check for you. Each option says what it costs before you pick it.'
		},
		{
			title: 'Changes find you',
			body: 'Every sync gets compared with the last one. New grades turn into one-line summaries in your activity feed, a desktop notification if a tab is open, and a push notification on your phone if you asked for it.'
		}
	];
</script>

<Seo
	title="How it works · Skylight"
	description="How Skylight signs in to Plano ISD Skyward for you, works your grades out from their assignments and category weights, and how accounts, password resets and syncing work."
	path="/how-it-works"
/>

<PageHero
	eyebrow="How it works"
	title="What happens when you sign in"
	lede="Skylight signs in to Skyward as you, reads the same pages you can read, and does the math somewhere nicer."
/>

<section class="band">
	<div class="wrap narrow">
		<ol class="steps" use:rise={{ children: true, y: 22, stagger: 0.09 }}>
			{#each STEPS as s (s.title)}
				<li class="card">
					<div>
						<h2>{s.title}</h2>
						<p>{s.body}</p>
					</div>
				</li>
			{/each}
		</ol>
	</div>
</section>

<section class="band tint">
	<div class="wrap">
		<div class="head" use:rise>
			<span class="eyebrow">Accounts</span>
			<h2>No email, because your Skyward login is the proof</h2>
			<p class="lede">
				You sign in with a Skylight username, which starts out as your Skyward username. There
				is no email address and nothing to verify. A working school login already proves who you
				are, and the app needs it anyway.
			</p>
		</div>

		<div class="tiles" use:rise={{ children: true, y: 22 }}>
			<div class="card tile">
				<span class="ico"><Icon name="check" size={19} /></span>
				<h3>Signing up</h3>
				<p>
					Creating an account signs in to Skyward once. If that fails, no account gets made.
					You pick a Skylight username and password. One account per student.
				</p>
			</div>
			<div class="card tile">
				<span class="ico"><Icon name="reset" size={19} /></span>
				<h3>Forgot your password?</h3>
				<p>
					Sign in to Skyward again. Skylight recognises the student behind that login and lets
					you set a new password. No email round-trip, because there is no email.
				</p>
			</div>
			<div class="card tile">
				<span class="ico"><Icon name="settings" size={19} /></span>
				<h3>Changing your mind</h3>
				<p>
					Background alerts go on and off in Settings whenever you like. Turning them off
					deletes the extra key copy, and Delete everything wipes the rest.
				</p>
			</div>
		</div>
	</div>
</section>

<section class="band">
	<div class="wrap split">
		<div class="splitcopy" use:rise>
			<span class="eyebrow">Syncing</span>
			<h2>What happens on a refresh</h2>
			<p class="lede">
				A sync signs in, reads the small screens first and the grade detail after, and skips
				anything that has not changed. A normal refresh does a fraction of the work of the first
				load.
			</p>
			<ul class="ticks">
				<li><Icon name="check" size={16} /> The first sync may run in two passes, and you can watch it happen</li>
				<li><Icon name="check" size={16} /> Courses that have not changed are skipped</li>
				<li><Icon name="check" size={16} /> Anything new is compared against the last snapshot to build your activity feed</li>
				<li><Icon name="check" size={16} /> With background alerts on, the same job runs every 15 minutes without you</li>
			</ul>
			<div class="actions">
				<a class="btn" href="/security">How the storage levels work <Icon name="arrow" size={16} /></a>
			</div>
		</div>
		<div use:rise={{ x: 24, y: 0 }}><MockActivity /></div>
	</div>
</section>

<section class="band tint">
	<div class="wrap narrow">
		<div class="head" use:rise>
			<span class="eyebrow">Worth knowing</span>
			<h2>Where this can go wrong</h2>
		</div>
		<div class="prose" use:rise={{ y: 18 }}>
			<p>
				Skylight reads Skyward's own website. If the district changes how that site works,
				Skylight can stop working until someone updates it. It is unofficial, it only supports
				Plano ISD Skyward logins, and it cannot do anything your own Skyward account cannot.
			</p>
			<p>
				It also inherits Skyward's security ceiling. Anyone who knows a student's Skyward login
				can already read everything Skylight shows by signing in to Skyward directly, and could
				use that login to reset that student's Skylight password.
			</p>
		</div>
	</div>
</section>

<CtaBand />

<style>
	.steps h2 {
		font-size: 1.12rem;
		letter-spacing: -0.015em;
		margin-bottom: 6px;
	}
	.split {
		display: grid;
		gap: clamp(28px, 5vw, 56px);
		align-items: center;
	}
	.splitcopy {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	@media (min-width: 900px) {
		.split {
			grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
		}
	}
	.ticks {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 11px;
	}
	.ticks li {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 11px;
		align-items: start;
		color: var(--text-2);
		line-height: 1.55;
		font-size: 0.95rem;
	}
	.ticks :global(svg) {
		color: var(--good);
		margin-top: 3px;
	}
</style>
