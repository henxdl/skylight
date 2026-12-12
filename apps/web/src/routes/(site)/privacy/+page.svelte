<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { rise } from '$lib/marketing/anim';
	import PageHero from '$lib/marketing/PageHero.svelte';
	import SecFold from '$lib/marketing/SecFold.svelte';
	import SecToc from '$lib/marketing/SecToc.svelte';
	import Seo from '$lib/marketing/Seo.svelte';

	const SECTIONS = [
		{ id: 'what-s-stored', label: "What's stored" },
		{ id: 'feedback', label: 'Feedback' },
		{ id: 'what-s-never-collected', label: "What's never collected" },
		{ id: 'who-else-is-involved', label: 'Who else is involved' },
		{ id: 'usage-counts', label: 'Usage counts' },
		{ id: 'how-your-account-is-linked-to-you', label: 'How your account is linked to you' },
		{ id: 'deleting-your-data', label: 'Deleting your data' },
		{ id: 'changes', label: 'Changes' }
	];
</script>

<Seo
	title="Privacy · Skylight"
	description="What Skylight stores, what it never collects, who else is involved, how usage is counted without tracking anyone, and how to delete everything."
	path="/privacy"
/>

<PageHero title="Privacy" lede="What Skylight collects, and what it doesn't." />

<section class="band plain">
	<div class="wrap lay">
		<SecToc items={SECTIONS} />

		<div class="col">
			<div use:rise={{ y: 18 }}>
				<SecFold id="what-s-stored" title="What's stored">
					<p>With an account, Skylight stores:</p>
					<ul>
						<li>your Skylight username and settings</li>
						<li>your Skyward login, encrypted, unless you use browser-only login</li>
						<li>your grades and Skyward message previews, encrypted</li>
						<li>
							push subscriptions, each with a device name like "Chrome on Android", if you turn on
							notifications
						</li>
					</ul>
					<p>
						Your browser also keeps an encrypted copy of your last sync so the app still opens without a
						connection. Signing out deletes it.
					</p>
					<p>
						Two cookies hold nothing about you: skylight_app only records that this browser has opened
						the app, so typing the address takes you straight there, and skylight_site remembers a
						visit to the home page for 10 minutes.
					</p>
					<p>
						With browser-only login, your Skyward login stays in your browser and the server keeps
						only a hash of your password. Device-only grades keeps your grades and activity in your
						browser too. Both are in Settings.
					</p>
					<p>
						Full messages and attachments are never stored. They pass through the server when you open
						them and stay in your browser until you close the tab. Opening a message in Skylight also
						marks it read in Skyward.
					</p>
					<p>
						<a class="u" href="/security">The security page</a> explains how the encryption works and
						what each storage level keeps.
					</p>
				</SecFold>
			</div>

			<section class="prose" use:rise={{ y: 18 }}>
				<h2 id="feedback">Feedback</h2>
				<p>
					Images attached to feedback are kept with the message and only the Skylight team can see them.
				</p>
			</section>

			<div use:rise={{ y: 18 }}>
				<SecFold id="what-s-never-collected" title="What's never collected" good>
					<ul>
						<li>an email address</li>
						<li>payment details</li>
						<li>advertising or third-party tracking</li>
					</ul>
				</SecFold>
			</div>

			<section class="prose" use:rise={{ y: 18 }}>
				<h2 id="who-else-is-involved">Who else is involved</h2>
				<p>
					Cloudflare hosts Skylight and runs the optional AI overview. The AI overview is sent your
					course names and grades only, and neither the request nor the answer is kept. Push
					services deliver notifications but can't read them. What-if changes never leave your
					browser.
				</p>
			</section>

			<section class="prose" use:rise={{ y: 18 }}>
				<h2 id="usage-counts">Usage counts</h2>
				<p>
					Skylight keeps daily totals of page views and feature use. To count unique visitors
					without knowing who they are, each visitor becomes a random code under a key that's
					replaced every day, week and month. When the period ends, the codes are counted and
					deleted along with the key, so visits on different days can't be linked. No cookie is set.
					If your browser sends Do Not Track or Global Privacy Control, the only thing counted is a daily total of app opens that sent it, with nothing else attached. Tour
					progress, such as which steps are viewed and skipped, is counted the same way,
					anonymously. Turning on dopamine mode is also counted with a code, and one code is kept
					so each person counts once ever. Students active in the last 30 days are counted with a
					lasting code and the date they were last active, which is deleted after 30 days. Next
					to that code I also keep the name of your school, taken from your academic history,
					and the date you were last active, so I can count students per school over all time, the
					past 7 days and the past 30 days. The school is not tied to your username or account.
				</p>
				<p>
					The same daily totals also cover sign-up and sign-in steps, rough time ranges such as how long
					a sync or a tab visit took, sync and page errors, popup and notification answers, installed
					app or browser tab, phone or desktop, and the hour new grades appear. Your grade level and the
					week you signed up are counted with the same weekly codes, which is how returning students are
					counted per sign-up week without keeping who they are.
				</p>
			</section>

			<section class="prose" use:rise={{ y: 18 }}>
				<h2 id="how-your-account-is-linked-to-you">How your account is linked to you</h2>
				<p>
					Your account is tied to you by a keyed one-way hash of your Skyward username, so the
					username is never stored in readable form. That's what lets you reset a forgotten password
					by signing in to Skyward, and why there's one account per student.
				</p>
			</section>

			<section class="prose" use:rise={{ y: 18 }}>
				<h2 id="deleting-your-data">Deleting your data</h2>
				<p>
					Settings has a Delete everything button. It signs you out everywhere right away, and 5
					minutes later it erases your account, keys, encrypted data, settings, sessions and audit
					log for good. Until then you can undo it from the page you land on after deleting.
				</p>
			</section>

			<section class="prose" use:rise={{ y: 18 }}>
				<h2 id="changes">Changes</h2>
				<p>
					If what Skylight stores changes, this page will be updated. New kinds of storage start
					switched off.
				</p>
			</section>
		</div>
	</div>
</section>

<style>
	.lay {
		display: grid;
		gap: 22px;
	}
	.col {
		display: grid;
		gap: 34px;
		min-width: 0;
		max-width: 720px;
	}
	/* clears the sticky header and the phone chip bar when jumping to a heading */
	.col :global(h2) {
		scroll-margin-top: 140px;
	}
	@media (min-width: 900px) {
		.lay {
			grid-template-columns: 200px minmax(0, 1fr);
			gap: 56px;
			align-items: start;
		}
		.col :global(h2) {
			scroll-margin-top: 100px;
		}
	}
</style>
