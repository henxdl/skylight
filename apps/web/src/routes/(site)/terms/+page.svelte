<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { rise } from '$lib/marketing/anim';
	import PageHero from '$lib/marketing/PageHero.svelte';
	import Seo from '$lib/marketing/Seo.svelte';
</script>

<Seo
	title="Terms · Skylight"
	description="Terms for Skylight, a free and unofficial grade app for Plano ISD Skyward: use your own login, nothing here is an official record, provided as is."
	path="/terms"
/>

<PageHero title="Terms" />

<section class="band plain">
	<div class="wrap narrow">
		<div class="prose" use:rise={{ y: 18 }}>
			<h2>Use your own login</h2>
			<p>
				Only sign in with your own Plano ISD Skyward login. There's one Skylight account per student.
			</p>

			<h2>It's unofficial</h2>
			<p>
				Skylight is an independent project. It isn't affiliated with, endorsed by or supported by
				Skyward, Inc., Qmlativ or Plano ISD. Skyward and Qmlativ are trademarks of their owners and
				are named here only to describe what Skylight connects to.
			</p>

			<h2>Nothing here is an official record</h2>
			<p>
				Grades and GPA in Skylight are calculated from data read out of Skyward. Check Skyward or
				your counselor for anything that counts, like rank or a scholarship application. Skylight
				carries no liability for a number here being wrong.
			</p>

			<h2>Provided as is</h2>
			<p>
				Skylight comes with no warranty. It can be down, it can be wrong, and a change to Skyward can
				break it without warning.
			</p>

			<h2>Your data</h2>
			<p>
				The <a class="u" href="/privacy">privacy page</a> covers what's stored. You can delete all of it
				from Settings at any time.
			</p>

			<h2>Fair use</h2>
			<p>
				Don't get around the rate limits, script the service, or use it to test logins that aren't
				yours. Access can be cut off for doing that.
			</p>

			<h2>License</h2>
			<p>
				The source code is licensed under PolyForm Noncommercial 1.0.0, which has its own warranty
				disclaimer.
			</p>

			<h2>Changes</h2>
			<p>These terms can change as the project does. Anything that stores more data starts off.</p>
		</div>
	</div>
</section>
