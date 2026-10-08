<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { rise } from '$lib/marketing/anim';
	import PageHero from '$lib/marketing/PageHero.svelte';
	import Seo from '$lib/marketing/Seo.svelte';
	import Toc from '$lib/marketing/Toc.svelte';

	let prose: HTMLElement | undefined = $state();
	let sections = $state<{ id: string; label: string }[]>([]);

	// toc is built from the h2s so it can't drift from the page, shown once ids exist
	onMount(() => {
		const hs = Array.from(prose?.querySelectorAll('h2') ?? []);
		sections = hs.map((h, i) => {
			h.id = `s${i + 1}`;
			return { id: h.id, label: h.textContent ?? '' };
		});
	});
</script>

<Seo
	title="Terms · Skylight"
	description="Terms for Skylight, a free and unofficial grade app for Plano ISD Skyward: use your own login, nothing here is an official record, provided as is."
	path="/terms"
/>

<PageHero title="Terms" />

<section class="band plain">
	<div class="wrap grid" class:has={sections.length > 0}>
		{#if sections.length}
			<Toc {sections} label="Sections" />
		{/if}
		<div class="prose" bind:this={prose}>
			<section class="sec" use:rise={{ y: 18 }}>
				<h2>Use your own login</h2>
				<p>
					Only sign in with your own Plano ISD Skyward login. There's one Skylight account per
					student.
				</p>
			</section>

			<section class="sec" use:rise={{ y: 18 }}>
				<h2>It's unofficial</h2>
				<p>
					Skylight is an independent project. It isn't affiliated with, endorsed by or supported by
					Skyward, Inc., Qmlativ or Plano ISD. Skyward and Qmlativ are trademarks of their owners
					and are named here only to describe what Skylight connects to.
				</p>
			</section>

			<section class="sec" use:rise={{ y: 18 }}>
				<h2>Nothing here is an official record</h2>
				<p>
					Grades and GPA in Skylight are calculated from data read out of Skyward. Check Skyward or
					your counselor for anything that counts, like rank or a scholarship application. Skylight
					carries no liability for a number here being wrong.
				</p>
			</section>

			<section class="sec" use:rise={{ y: 18 }}>
				<h2>Provided as is</h2>
				<p>
					Skylight comes with no warranty. It can be down, it can be wrong, and a change to Skyward
					can break it without warning.
				</p>
			</section>

			<section class="sec" use:rise={{ y: 18 }}>
				<h2>Your data</h2>
				<p>
					The <a class="u" href="/privacy">privacy page</a> covers what's stored. You can delete all of
					it from Settings at any time.
				</p>
			</section>

			<section class="sec" use:rise={{ y: 18 }}>
				<h2>Fair use</h2>
				<p>
					Don't get around the rate limits, script the service, or use it to test logins that aren't
					yours. Access can be cut off for doing that.
				</p>
			</section>

			<section class="sec" use:rise={{ y: 18 }}>
				<h2>License</h2>
				<p>
					The source code is licensed under PolyForm Noncommercial 1.0.0, which has its own warranty
					disclaimer.
				</p>
			</section>

			<section class="sec" use:rise={{ y: 18 }}>
				<h2>Changes</h2>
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
	}
	@media (min-width: 900px) {
		.grid.has {
			max-width: 980px;
			display: grid;
			grid-template-columns: 200px minmax(0, 1fr);
			gap: 56px;
		}
	}
</style>
