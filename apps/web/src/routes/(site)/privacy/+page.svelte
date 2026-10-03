<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { rise } from '$lib/marketing/anim';
	import PageHero from '$lib/marketing/PageHero.svelte';
	import Seo from '$lib/marketing/Seo.svelte';
</script>

<Seo
	title="Privacy · Skylight"
	description="What Skylight stores, what it never collects, who else is involved, how usage is counted without tracking anyone, and how to delete everything."
	path="/privacy"
/>

<PageHero title="Privacy" lede="What Skylight collects, and what it doesn't." />

<section class="band plain">
	<div class="wrap narrow">
		<div class="prose" use:rise={{ y: 18 }}>
			<h2>What's stored</h2>
			<p>Guest mode stores nothing on the server. With an account, Skylight stores:</p>
			<ul>
				<li>your Skylight username and settings</li>
				<li>your Skyward login, encrypted</li>
				<li>your grades, encrypted</li>
				<li>push subscriptions, if you turn on notifications</li>
			</ul>
			<p>
				<a class="u" href="/security">The security page</a> explains how the encryption works and what
				each storage level keeps.
			</p>

			<h2>Feedback</h2>
			<p>Images attached to feedback are kept with the message and only the Skylight team can see them.</p>

			<h2>What's never collected</h2>
			<ul>
				<li>an email address</li>
				<li>payment details</li>
				<li>advertising or third-party tracking</li>
			</ul>

			<h2>Who else is involved</h2>
			<p>
				Cloudflare hosts Skylight and runs the optional AI overview. The AI overview is sent your
				course names and grades only, and neither the request nor the answer is kept. Push services
				deliver notifications but can't read them. What-if changes never leave your browser.
			</p>

			<h2>Usage counts</h2>
			<p>
				Skylight keeps daily totals of page views and feature use. To count unique visitors without
				knowing who they are, each visitor becomes a random code under a key that's replaced every
				day and month. When the period ends, the codes are counted and deleted along with the key,
				so visits on different days can't be linked. No cookie is set. If your browser sends Do Not
				Track or Global Privacy Control, nothing is counted. Tour progress, such as which steps are viewed and skipped, is counted the same way, anonymously.
			</p>

			<h2>How your account is linked to you</h2>
			<p>
				Your account is tied to you by a keyed one-way hash of your Skyward username, so the
				username is never stored in readable form. That's what lets you reset a forgotten password
				by signing in to Skyward, and why there's one account per student.
			</p>

			<h2>Deleting your data</h2>
			<p>
				Settings has a Delete everything button. It removes your account, keys, encrypted data,
				settings, sessions and audit log, and none of it can be recovered. Turning off background
				alerts deletes the server's copy of your key and your push subscriptions.
			</p>

			<h2>Changes</h2>
			<p>
				If what Skylight stores changes, this page will be updated. New kinds of storage start
				switched off.
			</p>
		</div>
	</div>
</section>
