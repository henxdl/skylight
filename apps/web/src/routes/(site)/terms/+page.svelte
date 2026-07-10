<script lang="ts">
	import { rise } from '$lib/marketing/anim';
	import CtaBand from '$lib/marketing/CtaBand.svelte';
	import PageHero from '$lib/marketing/PageHero.svelte';
	import Seo from '$lib/marketing/Seo.svelte';
</script>

<Seo
	title="Terms · Skylight"
	description="Plain-language terms for Skylight: an unofficial, free, open-source grade manager for Plano ISD Skyward (Qmlativ), provided as is, with no affiliation to Skyward or Plano ISD."
	path="/terms"
/>

<PageHero
	eyebrow="Terms"
	title="Terms, in plain words"
	lede="Skylight is free, unofficial software. Here is what that means in practice."
/>

<section class="band">
	<div class="wrap narrow">
		<div class="prose" use:rise={{ y: 18 }}>
			<h2>Use your own account</h2>
			<p>
				Sign in with your own Plano ISD Skyward (Qmlativ) login, and only your own. Using
				someone else's credentials, here or anywhere else, is between you and the district.
				There is one Skylight account per student.
			</p>

			<h2>It is unofficial</h2>
			<p>
				<strong
					>Skylight is an independent project. It is not affiliated with, endorsed by, or supported by
					Skyward, Inc., Qmlativ, or Plano ISD.</strong
				>
				Skyward and Qmlativ are the trademarks of their respective owners, and are named here
				only to describe what Skylight connects to. Your use of Skyward itself is governed by
				the district's rules, not by this page.
			</p>

			<h2>Nothing here is an official record</h2>
			<p>
				Grades, GPA and class rank in Skylight are estimates, worked out from configured rules
				and from data read out of Skyward. They are not transcripts or official rank. Check
				Skyward, or ask your counsellor, for anything that counts.
			</p>

			<h2>Provided as is</h2>
			<p>
				Skylight comes with no warranty of any kind. It reads Skyward's own website, so a change
				there can break it without warning. It can be down, it can be wrong, and it can stop
				existing. Do not make a decision you cannot undo based on a number it showed you.
			</p>

			<h2>Your data is yours to remove</h2>
			<p>
				What Skylight stores depends on the level you pick, and the <a class="u"
				href="/privacy">privacy page</a> covers each one. Settings has a Delete everything
				button that removes every row Skylight holds about you, with no recovery. Guest mode
				saves nothing in the first place.
			</p>

			<h2>Fair use of the service</h2>
			<p>
				Skylight rate-limits sign-in, sign-up, account changes and syncing. Do not work around
				those limits, script the service, or use it to test credentials that are not yours. The
				limits are there to stop Skylight becoming a password-guessing proxy aimed at the
				school, and access can be refused to anyone doing it.
			</p>

			<h2>Licence</h2>
			<p>
				Skylight is open-source software licensed <strong>PolyForm Noncommercial 1.0.0</strong>. The licence
				covers the source code, which is how you can check any of this instead of taking its
				word, and it carries its own disclaimer of warranty.
			</p>

			<h2>Changes</h2>
			<p>
				These terms can change as the project does. Anything that would store more of your data
				than before stays off until you switch it on, and Settings says what each level keeps
				before you choose one.
			</p>
		</div>
	</div>
</section>

<CtaBand />
