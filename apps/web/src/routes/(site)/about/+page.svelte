<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import { rise } from '$lib/marketing/anim';
	import CtaBand from '$lib/marketing/CtaBand.svelte';
	import { REPO_URL } from '$lib/marketing/nav';
	import PageHero from '$lib/marketing/PageHero.svelte';
	import Seo from '$lib/marketing/Seo.svelte';
</script>

<Seo
	title="About · Skylight"
	description="Why Skylight exists, who made it, and what it isn't: a free, open-source grade app for Plano ISD students, not made by Skyward or the district."
	path="/about"
/>

<PageHero title="About" />

<section class="band plain">
	<div class="wrap narrow">
		<div class="prose" use:rise={{ y: 18 }}>
			<p>
				I made Skylight because checking a grade in Skyward takes too many clicks, and it never tells
				you when something new posts. I wanted one screen with every class on it, a way to see what I
				need on the next test, and a notification when a grade comes in.
			</p>
			<p>
				It's free and open source. The code is on <a
					class="u"
					href={REPO_URL}
					target="_blank"
					rel="noopener noreferrer">GitHub</a
				> under the PolyForm Noncommercial license, so you can see exactly what it does with your login.
				It's built with SvelteKit and TypeScript and runs on Cloudflare.
			</p>
			<p>
				Skylight isn't made by Skyward or Plano ISD, and it's not an official record. It reads
				Skyward's website, so if Skyward changes something, Skylight can break until I fix it. If you
				find a problem, use the feedback button in the app or open an issue on GitHub.
			</p>
			<p class="sig">henxdl</p>
		</div>
	</div>
</section>

<CtaBand />

<style>
	.prose p { font-size: 1.05rem; }
	.prose .sig { color: var(--text); font-weight: 600; }
</style>
