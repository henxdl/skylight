<!-- Copyright (c) 2026 henxdl. Licensed under the PolyForm Noncommercial License 1.0.0; see LICENSE. -->
<script lang="ts">
	import type { Action } from 'svelte/action';
	import { rise } from '$lib/marketing/anim';
	import CtaBand from '$lib/marketing/CtaBand.svelte';
	import { REPO_URL } from '$lib/marketing/nav';
	import PageHero from '$lib/marketing/PageHero.svelte';
	import Seo from '$lib/marketing/Seo.svelte';
	import { reducedMotion } from '$lib/motion';

	// adds .on once the paragraph is mostly on screen, so its highlights draw in after it rises
	const seen: Action<HTMLElement> = (node) => {
		if (reducedMotion() || typeof IntersectionObserver === 'undefined') {
			node.classList.add('on');
			return;
		}
		const io = new IntersectionObserver(
			(es) => {
				if (!es.some((e) => e.isIntersecting)) return;
				node.classList.add('on');
				io.disconnect();
			},
			{ threshold: 0.6 }
		);
		io.observe(node);
		return { destroy: () => io.disconnect() };
	};
</script>

<Seo
	title="About · Skylight"
	description="Why Skylight exists, who made it, and what it isn't: a free, source-available grade app for Plano ISD students, not made by Skyward or the district."
	path="/about"
/>

<PageHero title="About" />

<section class="band plain">
	<div class="wrap narrow">
		<div class="prose">
			<p class="lead" use:rise={{ y: 18 }} use:seen>
				I made Skylight because <mark>checking a grade in Skyward takes too many clicks</mark>, and
				it never tells you when something new posts. I wanted one screen with every class on it, a
				way to see what I need on the next test, and a notification when a grade comes in.
			</p>
			<p use:rise={{ y: 18, delay: 0.08 }} use:seen>
				Before that I was <mark>working out my GPA in a spreadsheet</mark> and typing long math
				equations into the search bar to figure out what I needed to max a class. Skylight replaced
				all of that.
			</p>
			<p use:rise={{ y: 18, delay: 0.16 }} use:seen>
				It's <mark>free and source-available</mark>. The code is on
				<a class="u" href={REPO_URL} target="_blank" rel="noopener noreferrer">GitHub</a> under the PolyForm
				Noncommercial license, so you can see exactly what it does with your login. It's built with SvelteKit
				and TypeScript and runs on Cloudflare.
			</p>
			<p use:rise={{ y: 18, delay: 0.24 }} use:seen>
				<mark>Skylight isn't made by Skyward or Plano ISD, and it's not an official record.</mark> It
				reads Skyward's website, so if Skyward changes something, Skylight can break until I fix it. If
				you find a problem, use the feedback button in the app or open an issue on GitHub.
			</p>
			<p class="sig" use:rise={{ y: 12, delay: 0.32 }} use:seen><span>henxdl</span></p>
		</div>
	</div>
</section>

<CtaBand />

<style>
	.prose p {
		font-size: 1.05rem;
		transition: opacity 0.3s ease;
	}
	.prose .lead {
		font-size: clamp(1.15rem, 2.4vw, 1.3rem);
		color: var(--text);
		line-height: 1.5;
	}
	.prose .sig {
		color: var(--text);
		font-weight: 600;
	}
	/* highlighter sweep behind the key statements, draws left to right once the paragraph is in view */
	mark {
		color: var(--text);
		border-radius: 3px;
		background: linear-gradient(
				color-mix(in srgb, var(--text) 16%, transparent),
				color-mix(in srgb, var(--text) 16%, transparent)
			)
			no-repeat 0 90% / 0% 0.45em;
		transition: background-size 0.9s cubic-bezier(0.2, 0.7, 0.2, 1) 0.35s;
		-webkit-box-decoration-break: clone;
		box-decoration-break: clone;
	}
	p:global(.on) mark {
		background-size: 100% 0.45em;
	}
	.sig span {
		position: relative;
		display: inline-block;
	}
	.sig span::after {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		bottom: -3px;
		height: 1px;
		background: var(--text-3);
		transform: scaleX(0);
		transform-origin: left;
		transition: transform 0.7s cubic-bezier(0.2, 0.7, 0.2, 1) 0.3s;
	}
	.sig:global(.on) span::after {
		transform: scaleX(1);
	}
	/* on hover-capable screens the paragraph you're reading stays bright, the rest step back */
	@media (hover: hover) and (pointer: fine) {
		.prose:hover p:not(:hover) {
			opacity: 0.55;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		mark {
			background-size: 100% 0.45em;
			transition: none;
		}
		.sig span::after {
			transform: scaleX(1);
			transition: none;
		}
		.prose p {
			transition: none;
		}
	}
</style>
