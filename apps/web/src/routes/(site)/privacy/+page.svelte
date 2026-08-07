<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { rise } from '$lib/marketing/anim';
	import CtaBand from '$lib/marketing/CtaBand.svelte';
	import PageHero from '$lib/marketing/PageHero.svelte';
	import Seo from '$lib/marketing/Seo.svelte';
	import TierTable from '$lib/marketing/TierTable.svelte';
</script>

<Seo
	title="Privacy · Skylight"
	description="What Skylight stores and what it never stores: three storage levels starting at guest mode (nothing on the server), no email address at all, what-if maths that never leaves your browser, an opt-in AI overview that stores nothing, and a delete-everything button."
	path="/privacy"
/>

<PageHero
	eyebrow="Privacy"
	title="What Skylight keeps, and what it never sees"
	lede="You choose. Guest mode saves nothing at all, and every level above it says what it keeps before you pick it."
/>

<section class="band">
	<div class="wrap">
		<div class="tiles" use:rise={{ children: true, y: 22 }}>
			<div class="card tile">
				<span class="ico"><Icon name="check" size={19} /></span>
				<h2>Never collected</h2>
				<ul>
					<li>No email address. You sign in with a Skylight username</li>
					<li>No verification email, so there is no inbox tied to you</li>
					<li>No advertising, no third-party trackers, and no cookie or ID that follows you</li>
					<li>No payment details. Skylight does not charge for anything</li>
				</ul>
			</div>
			<div class="card tile">
				<span class="ico"><Icon name="list" size={19} /></span>
				<h2>Only if you ask for it</h2>
				<ul>
					<li>Your Skyward login, encrypted, and only with an account</li>
					<li>Your grades, encrypted, same deal</li>
					<li>Push subscriptions, if you turn on phone notifications</li>
					<li>An AI overview request, if you turn it on and click it</li>
				</ul>
			</div>
			<div class="card tile">
				<span class="ico"><Icon name="x" size={19} /></span>
				<h2>Gone when you say so</h2>
				<ul>
					<li>Turning background alerts off removes the server-held copy of your key</li>
					<li>It also removes your push subscriptions</li>
					<li>Delete everything removes every row Skylight holds</li>
					<li>Guest mode has nothing to delete in the first place</li>
				</ul>
			</div>
		</div>
	</div>
</section>

<section class="band tint">
	<div class="wrap">
		<div class="head" use:rise>
			<span class="eyebrow">Storage levels</span>
			<h2>The three levels</h2>
			<p class="lede">
				Set in Settings, changeable at any time. Stepping back down deletes what was stored.
			</p>
		</div>
		<div use:rise={{ y: 22 }}><TierTable /></div>
	</div>
</section>

<section class="band">
	<div class="wrap narrow">
		<div class="prose" use:rise={{ y: 18 }}>
			<h2>Your Skyward password</h2>
			<p>
				It is used for one thing: <strong>signing in to Skyward as you.</strong> In guest mode
				it is not stored at all. You type it, Skylight uses it, and it is gone when you close
				the tab. With an account it is stored encrypted, under a key that comes from your
				<em>Skylight</em> password, which Skylight does not keep.
			</p>

			<h2>What-if math never leaves your browser</h2>
			<p>
				The what-if calculator and the solver run in the page you are looking at. Nothing you
				try is uploaded, logged or visible to anyone, including whoever runs Skylight.
			</p>

			<h2>The AI overview stores nothing</h2>
			<p>
				Turn it on and Skylight can write a short summary of how your classes are going. It is
				sent <strong>only your course names and grades</strong>, not your name, your login or
				your schedule. It runs on Cloudflare Workers AI, and neither the request nor the answer
				is stored. Leave it off and it never runs.
			</p>

			<h2>Notifications</h2>
			<p>
				Phone notifications use Web Push. Each message is encrypted to your device before it
				leaves, so the service relaying it cannot read it. Subscriptions are deleted when you
				turn notifications off, drop the background-alerts level, or delete your account.
			</p>

			<h2>Anonymous usage counts</h2>
			<p>
				Skylight counts how it gets used, so it can tell what is worth improving: how many times each
				page was opened, how many people signed up, signed in or synced, and how often each feature
				was used. <strong>Those are totals per day, never a record of what any one person did.</strong>
				They are kept on Skylight's own server, and no outside analytics company sees them.
			</p>
			<p>
				It also counts how many different students used it each day and each month. To do that without
				knowing who they were, it makes a new random key every day and every month, turns each student
				into a code under that key, and stores only the code, so the same student counts once. When
				the day or month ends, the codes are counted and then deleted along with the key. Codes from
				different days cannot be matched to each other, because each day's key is different. For people browsing without signing in, the code is made from their network address and their browser's
				user-agent string. Those two values are used only as the input to the code and are never stored as
				themselves. The codes for a day or a month are kept only until that period ends, then counted and
				deleted, and only the counts remain. Because the key changes every period, the same visitor gets a
				different code the next day or month, so codes cannot be linked across periods.
			</p>
			<p>
				No cookie is set for this and nothing is stored in your browser. If your browser sends Do Not
				Track or Global Privacy Control, nothing is counted from it at all.
			</p>

			<h2>Your account identity</h2>
			<p>
				There is no email address. You sign in with a Skylight username, which starts out as
				your Skyward username, and a working Skyward login is what proves the account. The
				account is tied to its student by a keyed one-way hash of the Skyward username; the
				username itself is never stored. That is what lets you reset a forgotten password by
				signing in to Skyward again, and why there is one Skylight account per student.
			</p>

			<h2>Deleting everything</h2>
			<p>
				Settings has a Delete everything button. It removes every row Skylight holds about you:
				the account, the keys, the encrypted blobs, your settings, your sessions and the audit
				log. Nothing is kept for later and nothing can be recovered.
			</p>

			<h2>Changes to this page</h2>
			<p>
				Skylight is a small independent project, not a company with a legal department. If what
				it stores changes, this page changes with it, and anything that stores more than before
				starts off.
			</p>
		</div>

		<div class="note" use:rise={{ y: 16 }}>
			<span class="mark"><Icon name="eye" size={18} /></span>
			<p>
				Skylight is not affiliated with, endorsed by, or supported by Skyward, Qmlativ or Plano
				ISD. Your Skyward account is still governed by the district's own policies. This page
				covers Skylight only.
			</p>
		</div>
	</div>
</section>

<CtaBand
	title="Prefer to store nothing at all?"
	body="Guest mode needs no account: your grades live in the browser tab and go away when you close it."
/>

<style>
	.tile h2 {
		font-size: 1.02rem;
		letter-spacing: -0.01em;
		font-weight: 600;
	}
	.note {
		margin-top: 26px;
	}
</style>
