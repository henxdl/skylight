<!-- Copyright (c) 2026 henxdl. Licensed under the Skylight Source License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { rise } from '$lib/marketing/anim';
	import PageHero from '$lib/marketing/PageHero.svelte';
	import Seo from '$lib/marketing/Seo.svelte';
	import Toc from '$lib/marketing/Toc.svelte';

	const SECTIONS = [
		{ id: 'own-login', label: 'Use your own login' },
		{ id: 'unofficial', label: "It's unofficial" },
		{ id: 'not-a-record', label: 'Nothing here is an official record' },
		{ id: 'as-is', label: 'Provided as is' },
		{ id: 'your-data', label: 'Your data' },
		{ id: 'fair-use', label: 'Fair use' },
		{ id: 'license', label: 'License' },
		{ id: 'changes', label: 'Changes' }
	];
</script>

<Seo
	title="Terms · Skylight"
	description="The rules for using the app: use your own login, treat every number as unofficial, and accept that it is provided as is."
	path="/terms"
/>

<PageHero title="Terms" />

<section class="band plain">
	<div class="wrap grid">
		<Toc sections={SECTIONS} label="Sections" />
		<div class="prose">
			<section class="sec" use:rise={{ y: 18 }}>
				<h2 id="own-login">Use your own login</h2>
				<p>
					Only sign in with your own Plano ISD Skyward login. There's one Skylight account per
					student.
				</p>
			</section>

			<section class="sec" use:rise={{ y: 18 }}>
				<h2 id="unofficial">It's unofficial</h2>
				<p>
					Skylight is an independent project. It isn't affiliated with, endorsed by or supported by
					Skyward, Inc., Qmlativ or Plano ISD. Skyward and Qmlativ are trademarks of their owners
					and are named here only to describe what Skylight connects to.
				</p>
			</section>

			<section class="sec" use:rise={{ y: 18 }}>
				<h2 id="not-a-record">Nothing here is an official record</h2>
				<p>
					Grades and GPA in Skylight are calculated from data read out of Skyward. Check Skyward or
					your counselor for anything that counts, like rank or a scholarship application. Skylight
					carries no liability for a number here being wrong.
				</p>
			</section>

			<section class="sec" use:rise={{ y: 18 }}>
				<h2 id="as-is">Provided as is</h2>
				<p>
					Skylight comes with no warranty. It can be down, it can be wrong, and a change to Skyward
					can break it without warning.
				</p>
			</section>

			<section class="sec" use:rise={{ y: 18 }}>
				<h2 id="your-data">Your data</h2>
				<p>
					The <a class="u" href="/privacy">privacy page</a> covers what's stored. You can delete all of
					it from Settings at any time.
				</p>
			</section>

			<section class="sec" use:rise={{ y: 18 }}>
				<h2 id="fair-use">Fair use</h2>
				<p>
					Don't get around the rate limits, script the service, or use it to test logins that aren't
					yours. Access can be cut off for doing that.
				</p>
			</section>

			<section class="sec" use:rise={{ y: 18 }}>
				<h2 id="license">License</h2>
				<p>
					The source code is licensed under the Skylight Source License 1.0.0. It allows
					noncommercial use and changes for your own use, does not allow distribution or hosting it
					for others, and has its own warranty disclaimer.
				</p>
			</section>

			<section class="sec" use:rise={{ y: 18 }}>
				<h2 id="changes">Changes</h2>
				<p>
					These terms can change as the project does. Anything that stores more data starts off.
				</p>
			</section>
		</div>
	</div>
</section>

<style>
	.grid {
		max-width: 760px;
	}
	.prose {
		gap: 34px;
		min-width: 0;
	}
	.sec {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.sec h2 {
		margin-top: 0;
		scroll-margin-top: 128px;
	}
	@media (min-width: 900px) {
		.grid {
			max-width: 980px;
			display: grid;
			grid-template-columns: 200px minmax(0, 1fr);
			gap: 56px;
		}
	}
</style>
